import { ShoppingBag, Truck, UserRound } from 'lucide-react';
import { formatMoney, type AdminOrderDetails as AdminOrderDetailsData } from '../lib/commerce';

const countryNames = new Intl.DisplayNames('fr-FR', { type: 'region' });
const paymentDate = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

type SavedAddress = NonNullable<AdminOrderDetailsData['shippingAddress']>;

function postalAddressLines(address: SavedAddress | null) {
  if (!address) return [];

  const locality = [address.postalCode, address.city].filter(Boolean).join(' ');
  const country = address.countryCode && /^[a-z]{2}$/i.test(address.countryCode)
    ? countryNames.of(address.countryCode)
    : address.countryCode;

  return [address.line1, address.line2, locality, address.state, country].filter(Boolean);
}

export function AdminOrderDetails({ order }: { order: AdminOrderDetailsData }) {
  const { billingAddress, currency, shippingAddress } = order;
  const deliveryLines = postalAddressLines(shippingAddress);
  const billingLines = postalAddressLines(billingAddress);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,21rem)]">
      <section className="min-w-0 border border-white/10 bg-white">
        <div className="flex items-center gap-3 px-4 py-4 sm:px-6">
          <ShoppingBag aria-hidden="true" size={18} className="shrink-0 text-struktur-orange" />
          <h2 className="font-display text-xl">Articles commandés</h2>
        </div>

        {order.items.length > 0 ? (
          <table className="w-full border-t border-white/10 text-left text-sm">
            <thead className="border-b border-white/10 bg-white/5 text-xs text-white/60">
              <tr>
                <th scope="col" className="py-3 pl-4 pr-2 font-medium sm:pl-6">Article</th>
                <th scope="col" className="hidden whitespace-nowrap px-2 py-3 text-right font-medium sm:table-cell">Prix unitaire</th>
                <th scope="col" className="px-2 py-3 text-right font-medium"><abbr title="Quantité">Qté</abbr></th>
                <th scope="col" className="py-3 pl-2 pr-4 text-right font-medium sm:pr-6">Total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => {
                const unitPrice = formatMoney(item.unitPriceCents, currency);

                return (
                  <tr key={item.id} className="border-b border-white/10 align-top">
                    <th scope="row" className="py-4 pl-4 pr-2 font-medium [overflow-wrap:anywhere] sm:pl-6">
                      {item.productName}
                      {item.variantName && <p className="mt-1 text-xs font-normal text-white/65">{item.variantName}</p>}
                      {item.sku && <p className="mt-1 text-xs font-normal text-white/60">Réf. {item.sku}</p>}
                    </th>
                    <td className="hidden whitespace-nowrap px-2 py-4 text-right tabular-nums sm:table-cell">{unitPrice}</td>
                    <td className="px-2 py-4 text-right tabular-nums">{item.quantity}</td>
                    <td className="whitespace-nowrap py-4 pl-2 pr-4 text-right font-medium tabular-nums sm:pr-6">
                      {formatMoney(item.unitPriceCents * item.quantity, currency)}
                      {item.quantity > 1 && <p className="mt-1 text-xs font-normal text-white/60 sm:hidden">{unitPrice} / unité</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="border-y border-white/10 px-4 py-5 text-sm text-white/65 sm:px-6">Aucun article enregistré pour cette commande.</p>
        )}

        <div className="px-4 py-5 sm:px-6">
          <dl className="ml-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-white/65">Sous-total</dt>
              <dd className="whitespace-nowrap tabular-nums">{formatMoney(order.subtotalCents, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-white/65">Livraison</dt>
              <dd className="whitespace-nowrap tabular-nums">{formatMoney(order.shippingCents, currency)}</dd>
            </div>
            {order.taxCents > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-white/65">Taxes</dt>
                <dd className="whitespace-nowrap tabular-nums">{formatMoney(order.taxCents, currency)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 border-t border-white/10 pt-3 text-base font-semibold">
              <dt>Total commande</dt>
              <dd className="whitespace-nowrap tabular-nums">{formatMoney(order.totalCents, currency)}</dd>
            </div>
          </dl>
          {order.paidAt && (
            <p className="mt-3 text-right text-xs text-white/65">
              Paiement reçu le <time dateTime={order.paidAt}>{paymentDate.format(new Date(order.paidAt))}</time>
            </p>
          )}
        </div>
      </section>

      <div className="grid min-w-0 gap-6 sm:grid-cols-2 xl:grid-cols-1">
        <section className="border border-white/10 bg-white p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <Truck aria-hidden="true" size={18} className="shrink-0 text-struktur-orange" />
            <h2 className="font-display text-xl">Adresse de livraison</h2>
          </div>
          <div className="break-words text-sm leading-6">
            {shippingAddress?.fullName && <p className="font-medium">{shippingAddress.fullName}</p>}
            {deliveryLines.length > 0 ? (
              <p className="whitespace-pre-line">{deliveryLines.join('\n')}</p>
            ) : (
              <p className="text-white/65">Aucune adresse de livraison enregistrée.</p>
            )}
            {shippingAddress?.phone && shippingAddress.phone !== billingAddress?.phone && (
              <p className="mt-3">
                <span className="block text-xs text-white/65">Téléphone du destinataire</span>
                <a href={`tel:${shippingAddress.phone}`} className="hover:underline">{shippingAddress.phone}</a>
              </p>
            )}
          </div>
        </section>

        <section className="border border-white/10 bg-white p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <UserRound aria-hidden="true" size={18} className="shrink-0 text-struktur-orange" />
            <h2 className="font-display text-xl">Coordonnées du client</h2>
          </div>
          {order.customerName && <p className="mb-2 break-words text-sm font-medium">{order.customerName}</p>}
          <dl className="space-y-3 break-words text-sm leading-6">
            <div>
              <dt className="text-xs text-white/65">E-mail</dt>
              <dd>
                {order.email ? (
                  <a href={`mailto:${order.email}`} className="underline underline-offset-4 hover:text-struktur-orange">{order.email}</a>
                ) : 'E-mail non renseigné'}
              </dd>
            </div>
            {billingAddress?.phone && (
              <div>
                <dt className="text-xs text-white/65">Téléphone</dt>
                <dd><a href={`tel:${billingAddress.phone}`} className="hover:underline">{billingAddress.phone}</a></dd>
              </div>
            )}
            {billingLines.length > 0 && (
              <div>
                <dt className="text-xs text-white/65">Adresse de facturation</dt>
                <dd className="whitespace-pre-line">{billingLines.join('\n')}</dd>
              </div>
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}
