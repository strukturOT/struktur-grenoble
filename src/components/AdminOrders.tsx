import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { formatMoney, getAdminOrderDetails, getAdminOrders, type AdminOrderDetails as OrderDetails, type StoreOrder } from '../lib/commerce';
import { AdminOrderDetails } from './AdminOrderDetails';

const ordersPath = '/admin/commandes';
const orderDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Europe/Paris' });
const paymentLabels: Record<string, string> = {
  pending: 'En attente',
  paid: 'Payé',
  failed: 'Échoué',
  refunded: 'Remboursé',
};
const orderLabels: Record<string, string> = {
  pending_payment: 'En attente de paiement',
  paid: 'Payée',
  processing: 'En préparation',
  fulfilled: 'Traitée',
  cancelled: 'Annulée',
  refunded: 'Remboursée',
};

const pageSearch = (page: number) => page > 1 ? `?page=${page}` : '';
const statusLabel = (labels: Record<string, string>, status: string) => labels[status] ?? status.replaceAll('_', ' ');

function positiveInteger(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

type RequestProps = { refreshKey: number; onRetry: () => void };

export default function AdminOrders(props: RequestProps) {
  const { orderNumber } = useParams();
  const [searchParams] = useSearchParams();
  const page = positiveInteger(searchParams.get('page')) ?? 1;

  if (orderNumber !== undefined) {
    return <OrderView key={orderNumber} orderNumber={positiveInteger(orderNumber)} page={page} {...props} />;
  }
  return <OrderList page={page} {...props} />;
}

function OrderList({ page, refreshKey, onRetry }: RequestProps & { page: number }) {
  const [response, setResponse] = useState<{
    page: number;
    refreshKey: number;
    orders: StoreOrder[];
    hasMore: boolean;
    failed: boolean;
  } | null>(null);
  const result = response?.page === page && response.refreshKey === refreshKey ? response : null;

  useEffect(() => {
    let active = true;
    void getAdminOrders(page - 1).then(
      ({ data, error, hasMore }) => {
        if (active) setResponse({ page, refreshKey, orders: data, hasMore, failed: Boolean(error) });
      },
      () => {
        if (active) setResponse({ page, refreshKey, orders: [], hasMore: false, failed: true });
      },
    );
    return () => { active = false; };
  }, [page, refreshKey]);

  return (
    <section className="py-4">
      <div className="mb-7">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-struktur-orange">Ventes</p>
        <h1 className="text-3xl font-display sm:text-4xl">Commandes</h1>
      </div>
      {!result && <p role="status" className="border-y border-white/10 px-3 py-5 text-sm text-white/65">Chargement des commandes…</p>}
      {result?.failed && <OrdersError message="Impossible de charger les commandes." onRetry={onRetry} />}
      {result && !result.failed && (result.orders.length ? (
        <div className="overflow-x-auto border-y border-white/10">
          <table className="w-full text-left">
            <thead className="border-b border-white/10 text-[10px] uppercase tracking-[0.06em] text-white/55">
              <tr>
                <th scope="col" className="px-3 py-4 font-medium">Commande</th>
                <th scope="col" className="hidden px-3 py-4 font-medium sm:table-cell">Date</th>
                <th scope="col" className="px-3 py-4 font-medium">Paiement</th>
                <th scope="col" className="hidden px-3 py-4 font-medium lg:table-cell">Statut</th>
                <th scope="col" className="px-3 py-4 font-medium">Total</th>
              </tr>
            </thead>
            <tbody>{result.orders.map((order) => <OrderRow key={order.id} order={order} page={page} />)}</tbody>
          </table>
        </div>
      ) : (
        <p className="border-y border-white/10 px-3 py-5 text-sm text-white/65">
          {page === 1 ? 'Aucune commande à afficher.' : 'Aucune commande sur cette page.'}
        </p>
      ))}
      {(page > 1 || result?.hasMore) && (
        <nav aria-label="Pages de commandes" className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {page > 1 && (
            <Link className="inline-flex min-h-10 items-center gap-2 underline-offset-4 hover:underline" to={ordersPath + pageSearch(page - 1)}>
              <ArrowLeft aria-hidden="true" size={15} /> Plus récentes
            </Link>
          )}
          {result?.hasMore && (
            <Link className="inline-flex min-h-10 items-center gap-2 underline-offset-4 hover:underline" to={ordersPath + pageSearch(page + 1)}>
              Plus anciennes <ArrowRight aria-hidden="true" size={15} />
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}

function OrderRow({ order, page }: { order: StoreOrder; page: number }) {
  return (
    <tr className="border-b border-white/10 last:border-0 hover:bg-white/5">
      <th scope="row" className="p-3 font-normal">
        <Link
          to={`${ordersPath}/${order.orderNumber}${pageSearch(page)}`}
          aria-label={`Voir les détails de la commande #${order.orderNumber}`}
          className="group inline-flex min-h-10 flex-col justify-center pr-1"
        >
          <span className="font-display text-lg">#{order.orderNumber}</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-white/65 underline underline-offset-4 group-hover:text-struktur-orange">
            Voir les détails <ArrowUpRight aria-hidden="true" size={12} />
          </span>
        </Link>
        <p className="mt-1 text-xs text-white/60 sm:hidden"><time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time></p>
      </th>
      <td className="hidden px-3 py-4 text-sm text-white/60 sm:table-cell"><time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time></td>
      <td className="px-3 py-4">
        <PaymentBadge status={order.paymentStatus} />
        <p className="mt-1 text-xs text-white/65 lg:hidden">{statusLabel(orderLabels, order.status)}</p>
      </td>
      <td className="hidden px-3 py-4 text-sm text-white/65 lg:table-cell">{statusLabel(orderLabels, order.status)}</td>
      <td className="whitespace-nowrap px-3 py-4 text-sm tabular-nums">{formatMoney(order.totalCents, order.currency)}</td>
    </tr>
  );
}

function PaymentBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.06em] ${status === 'paid' ? 'bg-green-500/10 text-green-800' : 'bg-white/10 text-white/70'}`}>
      {statusLabel(paymentLabels, status)}
    </span>
  );
}

function OrderView({ orderNumber, page, refreshKey, onRetry }: RequestProps & { orderNumber: number | null; page: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [response, setResponse] = useState<{ refreshKey: number; order: OrderDetails | null; failed: boolean } | null>(null);
  const result = response?.refreshKey === refreshKey ? response : null;
  const order = result?.order;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (orderNumber === null) return;
    let active = true;
    void getAdminOrderDetails(orderNumber).then(
      ({ data, error }) => {
        if (active) setResponse({ refreshKey, order: data, failed: Boolean(error) });
      },
      () => {
        if (active) setResponse({ refreshKey, order: null, failed: true });
      },
    );
    return () => { active = false; };
  }, [orderNumber, refreshKey]);

  return (
    <section className="py-4">
      <Link to={ordersPath + pageSearch(page)} className="inline-flex min-h-10 items-center gap-2 text-sm text-white/70 underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden="true" size={16} /> Retour aux commandes
      </Link>
      <div className="mb-6 mt-3 border-b border-white/10 pb-5">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-display focus:outline-none sm:text-4xl">
          {orderNumber === null ? 'Commande introuvable' : `Commande #${orderNumber}`}
        </h1>
        {order && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/65">
            <time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time>
            <span className="inline-flex items-center gap-2">Paiement <PaymentBadge status={order.paymentStatus} /></span>
            <span>Statut <span className="font-medium text-white/85">{statusLabel(orderLabels, order.status)}</span></span>
          </div>
        )}
      </div>
      {orderNumber !== null && !result && <p role="status" className="text-sm text-white/65">Chargement de la commande…</p>}
      {result?.failed && <OrdersError message="Impossible de charger les détails de la commande." onRetry={onRetry} />}
      {(orderNumber === null || (result && !result.failed && !order)) && <p className="text-sm text-white/65">Aucune commande ne correspond à ce numéro.</p>}
      {order && <AdminOrderDetails order={order} />}
    </section>
  );
}

function OrdersError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-struktur-orange/30 bg-struktur-orange/5 px-4 py-3 text-sm">
      <p role="alert">{message}</p>
      <button type="button" onClick={onRetry} className="min-h-10 font-medium underline underline-offset-4">Réessayer</button>
    </div>
  );
}
