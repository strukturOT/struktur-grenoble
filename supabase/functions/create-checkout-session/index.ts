import Stripe from 'npm:stripe@18.5.0';
import { corsHeaders, jsonResponse, safeError } from '../_shared/http.ts';
import { adminClient, userClient } from '../_shared/supabase.ts';
import { resolveShippingSettings } from '../_shared/shipping.ts';
import { checkoutOrderError } from '../_shared/checkout-errors.ts';
import { PURCHASES_PAUSED_MESSAGE, PURCHASES_SETTING_KEY, PURCHASES_UNAVAILABLE_MESSAGE, readPurchasesEnabled } from '../_shared/purchases.ts';

interface CheckoutLineInput {
  variantId: string;
  quantity: number;
  expectedPriceCents?: number;
}

interface CheckoutRequest {
  checkoutKey?: string;
  lines?: CheckoutLineInput[];
  expectedShippingCents?: number;
}

const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY') ?? '';

async function purchasesEnabled(admin: ReturnType<typeof adminClient>) {
  const { data, error } = await admin.from('site_settings').select('value').eq('key', PURCHASES_SETTING_KEY).maybeSingle();
  if (error) throw error;
  return readPurchasesEnabled(data);
}

async function expireOpenSession(stripe: Stripe, sessionId: string) {
  try {
    await stripe.checkout.sessions.expire(sessionId);
  } catch (error) {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === 'open') throw error;
  }
}

async function setPurchasesEnabled(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization) return jsonResponse(request, { error: 'Connexion requise.' }, 401);

  const user = userClient(authorization);
  const { data: { user: account }, error: authError } = await user.auth.getUser();
  if (authError || !account) return jsonResponse(request, { error: 'Session invalide. Reconnectez-vous.' }, 401);

  const { data: isAdmin, error: roleError } = await user.rpc('is_admin');
  if (roleError || isAdmin !== true) return jsonResponse(request, { error: 'Accès administrateur requis.' }, 403);

  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== 'boolean') return jsonResponse(request, { error: 'Statut de vente invalide.' }, 400);

  // The writer uses the same admin RLS policy as other site settings.
  const updatedAt = new Date();
  const { error } = await user.from('site_settings')
    .upsert({ key: PURCHASES_SETTING_KEY, value: body.enabled, updated_at: updatedAt.toISOString() }, { onConflict: 'key' });
  if (error) return jsonResponse(request, { error: 'Impossible d’enregistrer le statut des ventes.' }, 503);

  if (!body.enabled) {
    try {
      if (!stripeSecret) throw new Error('Stripe is not configured');
      const stripe = new Stripe(stripeSecret, { httpClient: Stripe.createFetchHttpClient() });
      const cutoff = Math.floor(updatedAt.getTime() / 1000);
      const origin = siteUrl();
      // Shop sessions expire after 30 minutes. Include overlap for requests already in progress.
      for await (const session of stripe.checkout.sessions.list({ status: 'open', created: { gte: cutoff - 3600, lte: cutoff }, limit: 100 })) {
        if (session.mode !== 'payment' || session.payment_link || !session.metadata?.order_id
          || session.metadata.order_id !== session.client_reference_id || !session.success_url) continue;
        const successUrl = new URL(session.success_url);
        if (successUrl.origin === origin && successUrl.pathname === '/checkout') await expireOpenSession(stripe, session.id);
      }
    } catch (error) {
      console.error('Unable to verify expiration of Stripe sessions', error);
      return jsonResponse(request, { enabled: false, error: 'Les nouveaux paiements sont bloqués. Réessayez pour vérifier la fermeture des tentatives déjà ouvertes.' }, 503);
    }
  }

  return jsonResponse(request, { enabled: body.enabled });
}

function currentShipping(admin: ReturnType<typeof adminClient>) {
  return resolveShippingSettings(async () => {
    const { data, error } = await admin.from('site_settings').select('value').eq('key', 'shipping').maybeSingle();
    if (error) throw new Error('Impossible de vérifier les frais de livraison. Réessayez.');
    return data;
  }, Deno.env.get('STRIPE_SHIPPING_RATE_CENTS'), Deno.env.get('STRIPE_SHIPPING_RATE_NAME'));
}

function siteUrl() {
  const value = Deno.env.get('SITE_URL');
  if (!value) throw new Error('Configuration manquante: SITE_URL');
  const parsed = new URL(value);
  return parsed.origin;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: { ...corsHeaders(request), 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS' } });
  }
  if (request.method === 'GET') {
    try { return jsonResponse(request, { shipping: await currentShipping(adminClient()) }); }
    catch { return jsonResponse(request, { error: 'Impossible de vérifier les frais de livraison. Réessayez avant le paiement.' }, 503); }
  }
  if (request.method === 'PUT') return setPurchasesEnabled(request);
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Méthode non autorisée.' }, 405);

  let orderId: string | null = null;
  let createdSessionId: string | null = null;
  let createdOrder = false;
  let stripe: Stripe | null = null;
  const admin = adminClient();

  try {
    if (!await purchasesEnabled(admin)) return jsonResponse(request, { error: PURCHASES_PAUSED_MESSAGE }, 503);
  } catch (error) {
    console.error('Unable to read online purchase setting', error);
    return jsonResponse(request, { error: PURCHASES_UNAVAILABLE_MESSAGE }, 503);
  }

  try {
    const authorization = request.headers.get('authorization');
    if (!authorization) return jsonResponse(request, { error: 'Connexion requise.' }, 401);

    const { data: { user }, error: authError } = await userClient(authorization).auth.getUser();
    if (authError || !user?.email) return jsonResponse(request, { error: 'Session invalide. Reconnectez-vous.' }, 401);

    const body = await request.json() as CheckoutRequest;
    if (!body.checkoutKey || !Array.isArray(body.lines) || body.lines.length === 0) {
      return jsonResponse(request, { error: 'Votre panier est invalide.' }, 400);
    }

    const { data: existing, error: existingError } = await admin.from('orders')
      .select('id, stripe_checkout_url, shipping_cents, created_at').eq('user_id', user.id).eq('checkout_key', body.checkoutKey)
      .eq('status', 'pending_payment').eq('payment_status', 'pending').maybeSingle();
    if (existingError) throw existingError;
    if (existing?.stripe_checkout_url && Date.parse(existing.created_at) + 30 * 60 * 1000 > Date.now()) {
      if (body.expectedShippingCents !== undefined && body.expectedShippingCents !== existing.shipping_cents) {
        return jsonResponse(request, { error: 'Cette tentative conserve un autre tarif de livraison. Vérifiez son montant réservé avant de reprendre le paiement.' }, 409);
      }
      return jsonResponse(request, { url: existing.stripe_checkout_url, orderId: existing.id });
    }

    if (!stripeSecret) throw new Error('Configuration manquante: STRIPE_SECRET_KEY');
    stripe = new Stripe(stripeSecret, { httpClient: Stripe.createFetchHttpClient() });
    const shipping = await currentShipping(admin);
    if (body.expectedShippingCents !== undefined && body.expectedShippingCents !== shipping.amount_cents) {
      return jsonResponse(request, { error: 'Les frais de livraison ont changé. Actualisez le panier avant de payer.' }, 409);
    }

    const rpcLines = body.lines.map((line) => ({
      variant_id: line.variantId,
      quantity: line.quantity,
      ...(line.expectedPriceCents !== undefined ? { expected_unit_price_cents: line.expectedPriceCents } : {}),
    }));

    const { data: orderResult, error: orderError } = await admin.rpc('create_pending_stripe_order', {
      p_user_id: user.id,
      p_checkout_key: body.checkoutKey,
      p_email: user.email,
      p_lines: rpcLines,
      p_shipping_cents: shipping.amount_cents,
      p_currency: 'EUR',
    });
    const result = orderResult as { order_id?: string; created?: boolean } | null;
    const pricingError = checkoutOrderError(orderError);
    if (pricingError) return jsonResponse(request, { error: pricingError.message }, pricingError.status);
    if (orderError || !result?.order_id) throw orderError ?? new Error('Impossible de préparer la commande.');
    orderId = result.order_id;
    createdOrder = result.created === true;

    const { data: order, error: fetchError } = await admin
      .from('orders')
      .select('id, order_number, currency, shipping_cents, stripe_checkout_url, order_items(product_name, variant_name, unit_price_cents, quantity)')
      .eq('id', orderId)
      .single();
    if (fetchError || !order) throw fetchError ?? new Error('Commande introuvable.');
    if (body.expectedShippingCents !== undefined && body.expectedShippingCents !== order.shipping_cents) {
      return jsonResponse(request, { error: 'Cette tentative conserve un autre tarif de livraison. Vérifiez son montant réservé avant de reprendre le paiement.' }, 409);
    }

    if (order.stripe_checkout_url) {
      return jsonResponse(request, { url: order.stripe_checkout_url, orderId: order.id });
    }

    const items = (order.order_items ?? []) as Array<{
      product_name: string;
      variant_name: string | null;
      unit_price_cents: number;
      quantity: number;
    }>;
    if (items.length === 0) throw new Error('La commande ne contient aucun article.');

    const origin = siteUrl();
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      locale: 'fr',
      customer_email: user.email,
      client_reference_id: order.id,
      metadata: { order_id: order.id, user_id: user.id, order_number: String(order.order_number) },
      line_items: items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: order.currency.toLowerCase(),
          unit_amount: item.unit_price_cents,
          tax_behavior: 'inclusive',
          product_data: {
            name: item.product_name,
            ...(item.variant_name ? { description: item.variant_name } : {}),
          },
        },
      })),
      shipping_address_collection: { allowed_countries: ['FR'] },
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: shipping.label,
          fixed_amount: { amount: order.shipping_cents, currency: order.currency.toLowerCase() },
          tax_behavior: 'inclusive',
        },
      }],
      phone_number_collection: { enabled: true },
      billing_address_collection: 'auto',
      success_url: `${origin}/checkout?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/panier?paiement=annule`,
      expires_at: Math.floor(Date.now() / 1000) + (30 * 60),
    }, { idempotencyKey: order.id });
    createdSessionId = session.id;

    if (!session.url) throw new Error('Stripe n’a pas retourné de page de paiement.');

    const { error: saveError } = await admin
      .from('orders')
      .update({ stripe_checkout_session_id: session.id, stripe_checkout_url: session.url })
      .eq('id', order.id)
      .eq('payment_status', 'pending');
    if (saveError) throw saveError;

    // Close a Stripe session created by a request already running when sales were paused.
    const stillEnabled = await purchasesEnabled(admin).catch((error) => {
      console.error('Unable to recheck online purchase setting', error);
      return false;
    });
    if (!stillEnabled) {
      try { await expireOpenSession(stripe, session.id); }
      catch (error) { console.error('Unable to expire a newly created Stripe session', error); }
      return jsonResponse(request, { error: PURCHASES_PAUSED_MESSAGE }, 503);
    }

    return jsonResponse(request, { url: session.url, orderId: order.id });
  } catch (error) {
    console.error('create-checkout-session', error);
    if (createdSessionId && stripe) {
      try { await stripe.checkout.sessions.expire(createdSessionId); } catch (expireError) {
        console.error('Unable to expire Stripe session', expireError);
      }
    }
    if (orderId && (createdOrder || createdSessionId)) {
      const { error: releaseError } = await admin.rpc('release_stripe_order_reservation', {
        p_order_id: orderId,
        p_checkout_session_id: null,
      });
      if (releaseError) console.error('Unable to release stock', releaseError);
    }
    return jsonResponse(request, { error: safeError(error) }, 400);
  }
});
