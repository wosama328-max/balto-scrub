-- ============================================================
-- bitora — 20_shipping_not_profit.sql
--
-- Accounting fix: collected shipping fees are NEVER profit.
-- Shipping is pass-through money: only a shortfall (courier cost
-- above what the customer paid, e.g. free shipping) reduces profit.
--
-- 1) Ensure orders.shipping_cost exists and backfill paid-shipping
--    orders (same as sql/18, idempotent).
-- 2) admin_dashboard_stats() profit = product revenue - product cost
--    - shipping shortfall.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/18.
-- ============================================================

alter table public.orders
  add column if not exists shipping_cost numeric(10,2) not null default 0;

update public.orders
set shipping_cost = shipping_fee
where shipping_cost = 0
  and shipping_fee > 0;

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales           numeric(12,2);
  v_product_revenue numeric(12,2);
  v_shipping_loss   numeric(12,2);
  v_cost            numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Total cash collected from orders (including shipping fees).
  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  -- Product revenue net of coupons, and only the shipping shortfall
  -- (cost above collected fee) — collected shipping is not profit.
  select coalesce(sum(greatest(o.subtotal - coalesce(o.discount, 0), 0)), 0),
         coalesce(sum(greatest(coalesce(o.shipping_cost, 0) - coalesce(o.shipping_fee, 0), 0)), 0)
    into v_product_revenue, v_shipping_loss
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_product_revenue - v_cost - v_shipping_loss,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;
