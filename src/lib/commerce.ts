import { supabase } from './supabase';
import { optimizeProductImage } from './imageOptimization';
import { brandNames } from './brands';
import { parseShippingSettings, type ShippingSettings } from '../../supabase/functions/_shared/shipping';
import { variantWriteValues } from './adminVariantPatch.mjs';
import { productPricing, rowPromotion, variantPricing, type ProductPromotion } from './promotions.mjs';

export type { ProductPromotion } from './promotions.mjs';

export type { ShippingSettings } from '../../supabase/functions/_shared/shipping';

export type ProductStatus = 'draft' | 'active' | 'archived';

export interface ProductVariant {
  id: string;
  name: string | null;
  sku: string;
  priceCents: number | null;
  stockQuantity: number;
  position: number;
  attributes: {
    [key: string]: unknown;
    colorway?: string;
    color?: string;
    colorCode?: string;
    size?: string;
    color_not_applicable?: boolean;
    source_size_missing?: boolean;
    size_confirmation_required?: boolean;
    manufacturer_reference?: string;
    source_reference?: string;
    source_supplier_reference?: string;
    source_gencode?: string;
    import_status?: 'media_required' | 'verified' | 'stock_zero' | 'identity_review';
    import_notes?: string;
  };
}

export interface ProductImage {
  id: string;
  imageUrl: string;
  altText: string | null;
  position: number;
  colorway: string | null;
}

export interface StoreCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  storagePath: string | null;
  position: number;
  productCount: number;
}

export interface StoreProduct {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  priceCents: number;
  promotion: ProductPromotion | null;
  isOutlet: boolean;
  currency: string;
  status: ProductStatus;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  category: StoreCategory | null;
  images: ProductImage[];
  variants: ProductVariant[];
}

interface ProductRow {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  description: string | null;
  seo_title: string | null;
  seo_description: string | null;
  price_cents: number;
  promotion_type: 'percentage' | 'fixed_price' | null;
  promotion_value: number | null;
  promotion_enabled: boolean;
  promotion_starts_at: string | null;
  promotion_ends_at: string | null;
  is_outlet: boolean;
  currency: string;
  status: ProductStatus;
  featured: boolean;
  created_at: string;
  updated_at: string;
  category_id: string | null;
  categories?: { id: string; name: string; slug: string; description: string | null; image_url: string | null; storage_path: string | null; position: number } | null;
  product_images?: Array<{ id: string; image_url: string; alt_text: string | null; position: number }>;
  product_variants?: Array<{ id: string; name: string | null; sku: string; price_cents: number | null; stock_quantity: number; position: number; attributes?: ProductVariant['attributes'] | null }>;
}

const productSelect = `
  id, name, slug, brand, description, seo_title, seo_description, price_cents, promotion_type, promotion_value, promotion_enabled, promotion_starts_at, promotion_ends_at, is_outlet, currency, status, featured, category_id, created_at, updated_at,
  categories (id, name, slug, description, image_url, storage_path, position),
  product_images (id, image_url, alt_text, position),
  product_variants (id, name, sku, price_cents, stock_quantity, position, attributes)
`;

const mapProduct = (row: ProductRow): StoreProduct => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  brand: row.brand,
  description: row.description,
  seoTitle: row.seo_title,
  seoDescription: row.seo_description,
  priceCents: row.price_cents,
  promotion: rowPromotion(row),
  isOutlet: row.is_outlet,
  currency: row.currency,
  status: row.status,
  featured: row.featured,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  category: row.categories ? {
    id: row.categories.id,
    name: row.categories.name,
    slug: row.categories.slug,
    description: row.categories.description,
    imageUrl: row.categories.image_url,
    storagePath: row.categories.storage_path,
    position: row.categories.position,
    productCount: 0,
  } : null,
  images: [...(row.product_images ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((image) => ({
      id: image.id,
      imageUrl: image.image_url,
      altText: image.alt_text,
      position: image.position,
      colorway: row.brand?.toLowerCase() === 'saucony' && image.alt_text?.startsWith(`${row.name} — `)
        ? image.alt_text.slice(`${row.name} — `.length).split(' — ')[0] || null
        : null,
    })),
  variants: [...(row.product_variants ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      priceCents: variant.price_cents,
      stockQuantity: variant.stock_quantity,
      position: variant.position,
      attributes: variant.attributes ?? {},
    })),
});

export const formatMoney = (amountCents: number, currency = 'EUR') =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(amountCents / 100);

export const productPrice = (product: StoreProduct) => productPricing(product).priceCents;

export const productImage = (product: StoreProduct) => {
  const availableColorway = productPricing(product).variant?.attributes.colorway;
  return (availableColorway ? product.images.find((image) => image.colorway === availableColorway)?.imageUrl : null)
    ?? product.images[0]?.imageUrl ?? null;
};

export interface CartVariantSnapshot {
  variantId: string;
  productId: string;
  name: string;
  brand: string | null;
  variantName: string | null;
  imageUrl: string | null;
  priceCents: number;
  originalPriceCents: number;
  promotionPercentage: number;
  currency: string;
  stockQuantity: number;
}

/** Re-read only the public catalogue data needed to verify a saved basket. */
export async function getCartVariantSnapshots(variantIds: string[]): Promise<CartVariantSnapshot[]> {
  if (variantIds.length === 0) return [];
  if (!supabase) throw new Error('La boutique n’est pas configurée.');

  interface CartVariantRow {
    id: string;
    product_id: string;
    name: string | null;
    sku: string;
    price_cents: number | null;
    stock_quantity: number;
    attributes: ProductVariant['attributes'] | null;
    products: {
      id: string;
      name: string;
      brand: string | null;
      price_cents: number;
      promotion_type: 'percentage' | 'fixed_price' | null;
      promotion_value: number | null;
      promotion_enabled: boolean;
      promotion_starts_at: string | null;
      promotion_ends_at: string | null;
      currency: string;
      product_images: Array<{ image_url: string; position: number; alt_text: string | null }>;
    };
  }

  const snapshots: CartVariantSnapshot[] = [];
  const uniqueIds = [...new Set(variantIds)];
  for (let offset = 0; offset < uniqueIds.length; offset += 100) {
    const { data, error } = await supabase.from('product_variants')
      .select('id, product_id, name, sku, price_cents, stock_quantity, attributes, products!inner(id, name, brand, price_cents, promotion_type, promotion_value, promotion_enabled, promotion_starts_at, promotion_ends_at, currency, product_images(image_url, position, alt_text))')
      .in('id', uniqueIds.slice(offset, offset + 100))
      .eq('products.status', 'active')
      .not('products.slug', 'like', 'test-%');
    if (error) throw error;

    for (const row of (data ?? []) as unknown as CartVariantRow[]) {
      const product = row.products;
      const images = [...(product.product_images ?? [])].sort((a, b) => a.position - b.position);
      const colorway = row.attributes?.colorway;
      const hasColorway = product.brand?.toLowerCase() === 'saucony' && colorway;
      const image = (hasColorway ? images.find((entry) => entry.alt_text?.startsWith(`${product.name} — ${colorway} — `)) : null) ?? images[0];
      const pricing = variantPricing(product, row);
      snapshots.push({
        variantId: row.id,
        productId: product.id,
        name: product.name,
        brand: product.brand,
        variantName: hasColorway ? `${colorway} · EU ${row.attributes?.size || row.name || ''}` : row.name,
        imageUrl: image?.image_url ?? null,
        priceCents: pricing.priceCents,
        originalPriceCents: pricing.originalPriceCents,
        promotionPercentage: pricing.percentage,
        currency: product.currency,
        stockQuantity: row.stock_quantity,
      });
    }
  }
  return snapshots;
}

export async function getPublishedProducts(options: { limit?: number; featured?: boolean } = {}) {
  if (!supabase) return { data: [] as StoreProduct[], error: null };

  let query = supabase
    .from('products')
    .select(productSelect)
    .eq('status', 'active')
    .not('slug', 'like', 'test-%')
    .order('created_at', { ascending: false });

  if (options.featured) query = query.eq('featured', true);
  if (options.limit) query = query.limit(options.limit);

  const { data, error } = await query;
  return { data: ((data ?? []) as unknown as ProductRow[]).map(mapProduct), error };
}

export async function getPublishedBrands() {
  if (!supabase) return { data: [] as string[], error: null };
  const rows: Array<{ brand: string | null }> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from('products').select('brand')
      .eq('status', 'active').not('slug', 'like', 'test-%').not('brand', 'is', null)
      .order('id', { ascending: true }).range(offset, offset + 999);
    if (error) return { data: [] as string[], error };
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: brandNames(rows), error: null };
}

const mapCategory = (row: { id: string; name: string; slug: string; description: string | null; image_url: string | null; storage_path: string | null; position: number; products?: Array<{ id: string }> }): StoreCategory => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  description: row.description,
  imageUrl: row.image_url,
  storagePath: row.storage_path,
  position: row.position,
  productCount: row.products?.length ?? 0,
});

export async function getPublishedCategories() {
  if (!supabase) return { data: [] as StoreCategory[], error: null };
  const [categoryResult, outletResult] = await Promise.all([supabase
    .from('categories')
    .select('id, name, slug, description, image_url, storage_path, position, products(id)')
    .eq('products.status', 'active')
    .not('products.slug', 'like', 'test-%')
    .order('position', { ascending: true })
    .order('name', { ascending: true }),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active').eq('is_outlet', true).not('slug', 'like', 'test-%'),
  ]);
  const error = categoryResult.error || outletResult.error;
  const categories = ((categoryResult.data ?? []) as unknown as Array<Parameters<typeof mapCategory>[0]>).map(mapCategory)
    .map((category) => category.slug === 'outlet' ? { ...category, productCount: outletResult.count ?? 0 } : category);
  return { data: categories.filter((category) => category.productCount > 0 || category.slug === 'outlet'), error };
}

export async function getPublishedProduct(slug: string) {
  if (slug.toLowerCase().startsWith('test-')) return { data: null as StoreProduct | null, error: null };
  if (!supabase) return { data: null as StoreProduct | null, error: null };

  const { data, error } = await supabase
    .from('products')
    .select(productSelect)
    .eq('status', 'active')
    .eq('slug', slug)
    .maybeSingle();

  return { data: data ? mapProduct(data as unknown as ProductRow) : null, error };
}

export interface NewProductInput {
  name: string;
  slug: string;
  brand: string;
  description: string;
  priceCents: number;
  preserveBasePrice?: boolean;
  isOutlet?: boolean;
  preserveOutlet?: boolean;
  currency: string;
  variants: Array<{
    id?: string;
    name: string;
    sku: string;
    priceCents: number | null;
    stockQuantity: number;
    preserveStockQuantity?: boolean;
    preservePriceCents?: boolean;
    attributes?: ProductVariant['attributes'];
  }>;
  status: ProductStatus;
  featured: boolean;
  categoryId: string | null;
}

export async function createProduct(input: NewProductInput, imageFile?: File | null) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const optimizedImage = imageFile ? await optimizeProductImage(imageFile) : null;

  const { data: product, error: productError } = await supabase
    .from('products')
    .insert({
      name: input.name,
      slug: input.slug,
      brand: input.brand || null,
      description: input.description || null,
      price_cents: input.priceCents,
      currency: input.currency.toUpperCase(),
      status: input.status,
      featured: input.featured,
      category_id: input.categoryId,
      is_outlet: input.isOutlet ?? false,
    })
    .select('id')
    .single();

  if (productError || !product) throw productError ?? new Error('Impossible de créer le produit.');

  const { error: variantError } = await supabase.from('product_variants').insert(
    input.variants.map((variant, position) => ({
      product_id: product.id,
      name: variant.name || null,
      sku: variant.sku,
      price_cents: variant.priceCents ?? input.priceCents,
      stock_quantity: variant.stockQuantity,
      attributes: variant.attributes ?? {},
      position,
    })),
  );
  if (variantError) throw variantError;

  if (optimizedImage) {
    const extension = optimizedImage.name.split('.').pop()?.toLowerCase() || 'webp';
    const filePath = `${product.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('product-images').upload(filePath, optimizedImage, {
      contentType: optimizedImage.type,
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const { data: publicUrl } = supabase.storage.from('product-images').getPublicUrl(filePath);
    const { error: imageError } = await supabase.from('product_images').insert({
      product_id: product.id,
      image_url: publicUrl.publicUrl,
      storage_path: filePath,
      alt_text: input.name,
      position: 0,
    });
    if (imageError) throw imageError;
  }

  return product.id;
}

/** Update the editable catalogue fields and retain every existing variant unless it is changed. */
export async function updateProduct(productId: string, input: NewProductInput, imageFile?: File | null) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const optimizedImage = imageFile ? await optimizeProductImage(imageFile) : null;

  const { error: productError } = await supabase
    .from('products')
    .update({
      name: input.name,
      slug: input.slug,
      brand: input.brand || null,
      description: input.description || null,
      ...(!input.preserveBasePrice ? { price_cents: input.priceCents } : {}),
      currency: input.currency.toUpperCase(),
      status: input.status,
      featured: input.featured,
      category_id: input.categoryId,
      ...(!input.preserveOutlet && input.isOutlet !== undefined ? { is_outlet: input.isOutlet } : {}),
    })
    .eq('id', productId);
  if (productError) throw productError;

  for (const [position, variant] of input.variants.entries()) {
    const values = variantWriteValues({ ...variant, priceCents: variant.priceCents ?? input.priceCents }, position);
    const { error } = variant.id
      ? await supabase.from('product_variants').update(values).eq('id', variant.id).eq('product_id', productId)
      : await supabase.from('product_variants').insert({ ...values, product_id: productId });
    if (error) throw error;
  }

  if (optimizedImage) {
    const extension = optimizedImage.name.split('.').pop()?.toLowerCase() || 'webp';
    const filePath = `${productId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('product-images').upload(filePath, optimizedImage, {
      contentType: optimizedImage.type,
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const { data: publicUrl } = supabase.storage.from('product-images').getPublicUrl(filePath);
    const { data: lastImage } = await supabase
      .from('product_images')
      .select('position')
      .eq('product_id', productId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error: imageError } = await supabase.from('product_images').insert({
      product_id: productId,
      image_url: publicUrl.publicUrl,
      storage_path: filePath,
      alt_text: input.name,
      position: (lastImage?.position ?? -1) + 1,
    });
    if (imageError) throw imageError;
  }
}

export async function getAdminProducts() {
  if (!supabase) return { data: [] as StoreProduct[], error: null };
  const { data, error } = await supabase.from('products').select(productSelect).order('updated_at', { ascending: false });
  return { data: ((data ?? []) as unknown as ProductRow[]).map(mapProduct), error };
}

/** Update only promotion fields; catalogue prices, stock and merchant edits stay intact. */
export async function saveProductPromotion(productId: string, promotion: ProductPromotion | null, expectedUpdatedAt?: string) {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  if (promotion && (!['percentage', 'fixed_price'].includes(promotion.type) || !Number.isInteger(promotion.value) || promotion.value <= 0 || (promotion.type === 'percentage' && promotion.value >= 100))) {
    throw new Error('Choisissez une réduction de 1 à 99 % ou un prix promotionnel positif.');
  }
  if (promotion && ((promotion.startsAt && !Number.isFinite(Date.parse(promotion.startsAt))) || (promotion.endsAt && !Number.isFinite(Date.parse(promotion.endsAt))) || (promotion.startsAt && promotion.endsAt && Date.parse(promotion.endsAt) <= Date.parse(promotion.startsAt)))) {
    throw new Error('La fin de la promotion doit se situer après son début.');
  }
  let query = supabase.from('products').update({
    promotion_type: promotion?.type ?? null,
    promotion_value: promotion?.value ?? null,
    promotion_enabled: promotion?.enabled ?? false,
    promotion_starts_at: promotion?.startsAt ?? null,
    promotion_ends_at: promotion?.endsAt ?? null,
  }).eq('id', productId);
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt);
  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Cette fiche a changé depuis son ouverture. Actualisez les données avant de modifier sa promotion.');
}

/** Atomic Outlet membership edit; original category, prices and inventory stay intact. */
export async function setProductsOutlet(productIds: string[], isOutlet: boolean) {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  const ids = [...new Set(productIds)];
  if (!ids.length || ids.length > 1000 || typeof isOutlet !== 'boolean') throw new Error('Sélectionnez entre 1 et 1 000 produits.');
  const { data, error } = await supabase.rpc('set_products_outlet', { p_product_ids: ids, p_is_outlet: isOutlet });
  if (error) throw new Error('Impossible de modifier la sélection Outlet. Actualisez le catalogue et réessayez.');
  if (data !== ids.length) throw new Error('La sélection a changé. Actualisez le catalogue avant de réessayer.');
}

export interface NewCategoryInput {
  name: string;
  slug: string;
  description: string;
  position: number;
}

export async function getAdminCategories() {
  if (!supabase) return { data: [] as StoreCategory[], error: null };
  const [categoryResult, outletResult] = await Promise.all([supabase
    .from('categories')
    .select('id, name, slug, description, image_url, storage_path, position, products(id)')
    .order('position', { ascending: true })
    .order('name', { ascending: true }),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('is_outlet', true),
  ]);
  return { data: ((categoryResult.data ?? []) as unknown as Array<Parameters<typeof mapCategory>[0]>).map(mapCategory)
    .map((category) => category.slug === 'outlet' ? { ...category, productCount: outletResult.count ?? 0 } : category), error: categoryResult.error || outletResult.error };
}

async function uploadCategoryImage(categoryId: string, file: File) {
  const optimizedImage = await optimizeProductImage(file);
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const extension = optimizedImage.name.split('.').pop()?.toLowerCase() || 'webp';
  const storagePath = `${categoryId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from('category-images').upload(storagePath, optimizedImage, { contentType: optimizedImage.type, upsert: false });
  if (uploadError) throw uploadError;
  const { data } = supabase.storage.from('category-images').getPublicUrl(storagePath);
  return { imageUrl: data.publicUrl, storagePath };
}

export async function createCategory(input: NewCategoryInput, imageFile?: File | null) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { data: category, error } = await supabase.from('categories').insert({ name: input.name, slug: input.slug, description: input.description || null, position: input.position }).select('id').single();
  if (error || !category) throw error ?? new Error('Impossible de créer la catégorie.');
  if (imageFile) {
    const media = await uploadCategoryImage(category.id, imageFile);
    const { error: imageError } = await supabase.from('categories').update(media).eq('id', category.id);
    if (imageError) throw imageError;
  }
  return category.id;
}

export async function updateCategory(categoryId: string, input: NewCategoryInput, imageFile?: File | null, previousStoragePath?: string | null) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { data: previous, error: previousError } = await supabase.from('categories').select('slug').eq('id', categoryId).single();
  if (previousError) throw previousError;
  if (previous.slug === 'outlet' && input.slug !== 'outlet') throw new Error('La rubrique Outlet doit conserver son adresse. Vous pouvez modifier son titre et son visuel.');
  const { error } = await supabase.from('categories').update({ name: input.name, slug: input.slug, description: input.description || null, position: input.position }).eq('id', categoryId);
  if (error) throw error;
  if (imageFile) {
    const media = await uploadCategoryImage(categoryId, imageFile);
    const { error: imageError } = await supabase.from('categories').update(media).eq('id', categoryId);
    if (imageError) throw imageError;
    if (previousStoragePath) await supabase.storage.from('category-images').remove([previousStoragePath]);
  }
}

export async function deleteCategory(category: StoreCategory) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  if (category.slug === 'outlet') throw new Error('La rubrique Outlet reste disponible. Retirez ses produits depuis le catalogue si nécessaire.');
  const { error } = await supabase.from('categories').delete().eq('id', category.id);
  if (error) throw error;
  if (category.storagePath) await supabase.storage.from('category-images').remove([category.storagePath]);
}

export async function updateProductStatus(productId: string, status: ProductStatus) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { error } = await supabase.from('products').update({ status }).eq('id', productId);
  if (error) throw error;
}

export interface StoreCustomer {
  id: string;
  fullName: string | null;
  email: string | null;
  role: 'customer' | 'admin';
  createdAt: string;
}

export interface ContactMessage {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  message: string;
  status: 'new' | 'read' | 'closed';
  createdAt: string;
}

export async function getAdminCustomers() {
  if (!supabase) return { data: [] as StoreCustomer[], error: null };
  const { data, error } = await supabase.from('profiles').select('id, full_name, email, role, created_at').order('created_at', { ascending: false });
  return {
    data: (data ?? []).map((profile) => ({
      id: profile.id,
      fullName: profile.full_name,
      email: profile.email,
      role: profile.role as StoreCustomer['role'],
      createdAt: profile.created_at,
    })),
    error,
  };
}

export async function updateCustomerRole(customerId: string, role: StoreCustomer['role']) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { error } = await supabase.from('profiles').update({ role }).eq('id', customerId);
  if (error) throw error;
}

export async function getAdminMessages() {
  if (!supabase) return { data: [] as ContactMessage[], error: null };
  const { data, error } = await supabase.from('contact_messages').select('id, user_id, full_name, email, message, status, created_at').order('created_at', { ascending: false }).limit(100);
  return {
    data: (data ?? []).map((item) => ({
      id: item.id,
      userId: item.user_id,
      fullName: item.full_name,
      email: item.email,
      message: item.message,
      status: item.status as ContactMessage['status'],
      createdAt: item.created_at,
    })),
    error,
  };
}

export async function updateMessageStatus(messageId: string, status: ContactMessage['status']) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { error } = await supabase.from('contact_messages').update({ status }).eq('id', messageId);
  if (error) throw error;
}

export async function sendContactMessage(input: { fullName: string; email: string; message: string; userId?: string | null }) {
  if (!supabase) throw new Error('La messagerie est momentanément indisponible.');
  const { error } = await supabase.from('contact_messages').insert({
    full_name: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    message: input.message.trim(),
    user_id: input.userId ?? null,
  });
  if (error) throw error;
}

export interface StoreOrder {
  id: string;
  userId: string;
  orderNumber: number;
  status: string;
  paymentStatus: string;
  totalCents: number;
  currency: string;
  createdAt: string;
}

export interface OrderAddress {
  fullName: string | null;
  line1: string | null;
  line2: string | null;
  postalCode: string | null;
  city: string | null;
  state: string | null;
  countryCode: string | null;
  phone: string | null;
}

export interface OrderItem {
  id: string;
  productName: string;
  variantName: string | null;
  sku: string | null;
  unitPriceCents: number;
  quantity: number;
}

export interface AdminOrderDetails extends StoreOrder {
  customerName: string | null;
  email: string;
  shippingAddress: OrderAddress | null;
  billingAddress: OrderAddress | null;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  paidAt: string | null;
  items: OrderItem[];
}

const mapOrder = (row: { id: string; user_id: string; order_number: number; status: string; payment_status: string; total_cents: number; currency: string; created_at: string }): StoreOrder => ({
  id: row.id,
  userId: row.user_id,
  orderNumber: row.order_number,
  status: row.status,
  paymentStatus: row.payment_status,
  totalCents: row.total_cents,
  currency: row.currency,
  createdAt: row.created_at,
});

export async function getCustomerOrders() {
  if (!supabase) return { data: [] as StoreOrder[], error: null };
  const { data, error } = await supabase.from('orders').select('id, user_id, order_number, status, payment_status, total_cents, currency, created_at').order('created_at', { ascending: false });
  return { data: ((data ?? []) as Array<Parameters<typeof mapOrder>[0]>).map(mapOrder), error };
}

export async function getAdminOrders(pageIndex?: number) {
  const emptyOrders = { data: [] as StoreOrder[], hasMore: false };
  if (!supabase) return { ...emptyOrders, error: null };

  const pageSize = 20;
  const offset = (pageIndex ?? 0) * pageSize;
  if (pageIndex !== undefined && (!Number.isInteger(pageIndex) || pageIndex < 0 || !Number.isSafeInteger(offset + pageSize))) {
    return { ...emptyOrders, error: new Error('Numéro de page invalide.') };
  }

  const query = supabase.from('orders')
    .select('id, user_id, order_number, status, payment_status, total_cents, currency, created_at')
    .order('created_at', { ascending: false })
    .order('order_number', { ascending: false });
  const { data, error } = await (pageIndex === undefined ? query.limit(pageSize) : query.range(offset, offset + pageSize));
  if (error) return { ...emptyOrders, error };

  const rows = (data ?? []) as Array<Parameters<typeof mapOrder>[0]>;
  return {
    data: rows.slice(0, pageSize).map(mapOrder),
    error: null,
    hasMore: pageIndex !== undefined && rows.length > pageSize,
  };
}

type OrderDetailsRow = Parameters<typeof mapOrder>[0] & {
  email: string;
  shipping_address: unknown;
  billing_address: unknown;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  paid_at: string | null;
  order_items: Array<{
    id: string;
    product_name: string;
    variant_name: string | null;
    sku: string | null;
    unit_price_cents: number;
    quantity: number;
  }> | null;
};

const optionalOrderText = (value: unknown) => typeof value === 'string' ? value.trim() || null : null;

function mapOrderAddress(value: unknown): OrderAddress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const snapshot = value as Record<string, unknown>;
  const address: OrderAddress = {
    fullName: optionalOrderText(snapshot.full_name),
    line1: optionalOrderText(snapshot.line1),
    line2: optionalOrderText(snapshot.line2),
    postalCode: optionalOrderText(snapshot.postal_code),
    city: optionalOrderText(snapshot.city),
    state: optionalOrderText(snapshot.state),
    countryCode: optionalOrderText(snapshot.country_code),
    phone: optionalOrderText(snapshot.phone),
  };
  return Object.values(address).some(Boolean) ? address : null;
}

export async function getAdminOrderDetails(orderNumber: number): Promise<{ data: AdminOrderDetails | null; error: Error | null }> {
  if (!supabase) return { data: null, error: new Error('La boutique n’est pas configurée.') };
  const { data, error } = await supabase.from('orders')
    .select(`
      id, user_id, order_number, status, payment_status, total_cents, currency, created_at,
      email, shipping_address, billing_address, subtotal_cents, shipping_cents, tax_cents, paid_at,
      order_items (id, product_name, variant_name, sku, unit_price_cents, quantity)
    `)
    .eq('order_number', orderNumber)
    .order('created_at', { referencedTable: 'order_items' })
    .order('id', { referencedTable: 'order_items' })
    .maybeSingle();
  if (error || !data) return { data: null, error };

  const row = data as OrderDetailsRow;
  const billingAddress = mapOrderAddress(row.billing_address);
  let customerName = billingAddress?.fullName ?? null;
  if (!customerName) {
    const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', row.user_id).maybeSingle();
    customerName = optionalOrderText(profile?.full_name);
  }
  return {
    data: {
      ...mapOrder(row),
      customerName,
      email: row.email,
      shippingAddress: mapOrderAddress(row.shipping_address),
      billingAddress,
      subtotalCents: row.subtotal_cents,
      shippingCents: row.shipping_cents,
      taxCents: row.tax_cents,
      paidAt: row.paid_at,
      items: (row.order_items ?? []).map((item) => ({
        id: item.id,
        productName: item.product_name,
        variantName: item.variant_name,
        sku: item.sku,
        unitPriceCents: item.unit_price_cents,
        quantity: item.quantity,
      })),
    },
    error: null,
  };
}

export async function startStripeCheckout(
  lines: Array<{ variantId: string; quantity: number; expectedPriceCents?: number }>,
  checkoutKey: string,
  expectedShippingCents?: number,
) {
  if (!supabase) throw new Error('Supabase n’est pas configuré.');
  const { data, error } = await supabase.functions.invoke('create-checkout-session', {
    body: { lines, checkoutKey, ...(expectedShippingCents === undefined ? {} : { expectedShippingCents }) },
  });
  if (error) {
    let message = error.message;
    const context = (error as { context?: Response }).context;
    if (context) {
      try {
        const payload = await context.clone().json() as { error?: string };
        if (payload.error) message = payload.error;
      } catch {
        // Keep the original invocation error when the response is not JSON.
      }
    }
    throw new Error(message);
  }
  if (!data?.url) throw new Error('Impossible d’ouvrir la page de paiement.');
  return data as { url: string; orderId: string };
}

export async function getShippingSettings(): Promise<ShippingSettings> {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  const { data, error } = await supabase.functions.invoke('create-checkout-session', { method: 'GET' });
  if (error || !data?.shipping) throw new Error('Impossible de vérifier les frais de livraison. Réessayez avant le paiement.');
  return parseShippingSettings(data.shipping);
}

export async function saveShippingSettings(input: ShippingSettings): Promise<ShippingSettings> {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  const setting = parseShippingSettings(input);
  const { data, error } = await supabase.from('site_settings')
    .upsert({ key: 'shipping', value: setting, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    .select('value').single();
  if (error || !data) throw new Error('Impossible d’enregistrer le tarif de livraison. Vérifiez votre accès administrateur et réessayez.');
  return parseShippingSettings(data.value);
}

export const isStripeCheckoutUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com' && (!url.port || url.port === '443') && !url.username && !url.password;
  } catch { return false; }
};

export interface PendingCheckout {
  orderId: string;
  url: string | null;
  subtotalCents: number;
  totalCents: number;
  shippingCents: number;
  currency: string;
  expiresAt: number;
}

/** The signed-in shopper can resume only their own existing, unchanged basket. */
export async function getPendingCheckout(checkoutKey: string, userId: string): Promise<PendingCheckout | null> {
  if (!supabase) throw new Error('La boutique n’est pas configurée.');
  const { data, error } = await supabase.from('orders')
    .select('id, stripe_checkout_url, subtotal_cents, shipping_cents, total_cents, currency, created_at')
    .eq('user_id', userId).eq('checkout_key', checkoutKey)
    .eq('status', 'pending_payment').eq('payment_status', 'pending').maybeSingle();
  if (error) throw new Error('Impossible de vérifier votre tentative de paiement. Réessayez.');
  if (!data) return null;
  if (data.stripe_checkout_url && !isStripeCheckoutUrl(data.stripe_checkout_url)) throw new Error('Cette page de paiement est indisponible. Réessayez.');
  return {
    orderId: data.id,
    url: data.stripe_checkout_url,
    subtotalCents: data.subtotal_cents,
    totalCents: data.total_cents,
    shippingCents: data.shipping_cents ?? Math.max(0, data.total_cents - data.subtotal_cents),
    currency: data.currency,
    expiresAt: new Date(data.created_at).getTime() + 30 * 60 * 1000,
  };
}

export async function getCheckoutOrderBySession(sessionId: string) {
  if (!supabase) return { data: null as StoreOrder | null, error: new Error('Supabase n’est pas configuré.') };
  const { data, error } = await supabase
    .from('orders')
    .select('id, user_id, order_number, status, payment_status, total_cents, currency, created_at')
    .eq('stripe_checkout_session_id', sessionId)
    .maybeSingle();
  return { data: data ? mapOrder(data as Parameters<typeof mapOrder>[0]) : null, error };
}
