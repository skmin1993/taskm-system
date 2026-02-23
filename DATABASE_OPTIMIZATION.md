# DATABASE_OPTIMIZATION.md

---

## Part A — Query Optimization

### 1. SQL Query — Top 10 Users by Total Spending (Last 30 Days)

```sql
SELECT
  u.id,
  u.username,
  u.email,
  COUNT(DISTINCT o.id)        AS total_orders,
  SUM(o.total_amount)         AS total_spent
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE
  o.status = 'completed'
  AND o.created_at >= NOW() - INTERVAL '30 days'
GROUP BY u.id, u.username, u.email
ORDER BY total_spent DESC
LIMIT 10;
```

---

### Indexes to Add

```sql
-- Speed up filtering orders by date and status
CREATE INDEX idx_orders_created_at ON orders (created_at);
CREATE INDEX idx_orders_status     ON orders (status);

-- Speed up joining orders to users
CREATE INDEX idx_orders_user_id ON orders (user_id);

-- Composite index for the exact WHERE clause used in this query
CREATE INDEX idx_orders_status_created_at ON orders (status, created_at);
```

**2. Why these indexes?**
- `created_at` and `status` are in the `WHERE` clause — without an index, PostgreSQL scans every row
- `user_id` is the `JOIN` column — an index makes the join much faster
- The composite index on `(status, created_at)` lets PostgreSQL filter both conditions in one step

---

### 3. If Still Slow With Millions of Records

**1. Materialized View**
Pre-compute and store the result so the query does not run from scratch every time:
```sql
CREATE MATERIALIZED VIEW top_spenders_30d AS
SELECT
  u.id, u.username, u.email,
  COUNT(DISTINCT o.id) AS total_orders,
  SUM(o.total_amount)  AS total_spent
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE o.status = 'completed'
  AND o.created_at >= NOW() - INTERVAL '30 days'
GROUP BY u.id, u.username, u.email
ORDER BY total_spent DESC
LIMIT 10;

-- Refresh on a schedule (e.g. every hour via cron)
REFRESH MATERIALIZED VIEW top_spenders_30d;
```

**2. Table Partitioning**
Partition the `orders` table by month so queries only scan the relevant partition:
```sql
CREATE TABLE orders (
  id UUID,
  user_id UUID,
  total_amount DECIMAL(10,2),
  status VARCHAR(50),
  created_at TIMESTAMP DEFAULT NOW()
) PARTITION BY RANGE (created_at);

CREATE TABLE orders_2026_02 PARTITION OF orders
  FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
```

**3. Aggregation Table**
Maintain a running `user_spending_summary` table that is updated on each order, so the report query just reads from a small summary table instead of scanning all orders.

---

## Part B — Design Challenge

### 1. Database Schema Changes

To store the last 50 products each user viewed and track when they viewed each product, a new `recently_viewed` table is added:

```sql
CREATE TABLE recently_viewed (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  viewed_at  TIMESTAMP NOT NULL DEFAULT NOW(),

  -- One row per user+product combination
  -- If the same product is viewed again, viewed_at is updated instead of adding a duplicate
  UNIQUE (user_id, product_id)
);

-- Fast lookup of all viewed products for a user
CREATE INDEX idx_recently_viewed_user_id ON recently_viewed (user_id);

-- Fast retrieval ordered by most recently viewed (used to get the latest 50)
CREATE INDEX idx_recently_viewed_viewed_at ON recently_viewed (user_id, viewed_at DESC);
```

**How the 50-item limit is enforced:**
When a user views a product, the app does two things:
1. Inserts or updates the row (upsert) — so re-viewing a product just updates `viewed_at`
2. Deletes any rows beyond the 50 most recent for that user

```sql
-- Step 1: Upsert the viewed product
INSERT INTO recently_viewed (user_id, product_id, viewed_at)
VALUES (:user_id, :product_id, NOW())
ON CONFLICT (user_id, product_id)
DO UPDATE SET viewed_at = NOW();

-- Step 2: Delete rows beyond the 50 most recent
DELETE FROM recently_viewed
WHERE user_id = :user_id
  AND id NOT IN (
    SELECT id FROM recently_viewed
    WHERE user_id = :user_id
    ORDER BY viewed_at DESC
    LIMIT 50
  );
```

---

### 2. SQL or NoSQL?

**Use Redis alongside PostgreSQL.**

| Storage | Purpose |
|---|---|
| **Redis** | Fast in-memory read for homepage display (sub-millisecond) |
| **PostgreSQL** | Persistent storage and source of truth |

Redis is ideal here because:
- The homepage needs this data on every load — speed matters
- Redis has a native sorted set structure (`ZADD`) that stores up to 50 items ordered by timestamp with no extra logic
- PostgreSQL keeps a durable copy in case Redis is cleared or restarted

---

### Handling the 50-Item Limit

**In Redis** — use a sorted set with `viewed_at` as the score:
```
ZADD recently_viewed:<user_id> <timestamp> <product_id>
ZREMRANGEBYRANK recently_viewed:<user_id> 0 -51   -- remove oldest if over 50
```

**In PostgreSQL** — enforce limit with a trigger:
```sql
CREATE OR REPLACE FUNCTION enforce_recently_viewed_limit()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM recently_viewed
  WHERE user_id = NEW.user_id
    AND id NOT IN (
      SELECT id FROM recently_viewed
      WHERE user_id = NEW.user_id
      ORDER BY viewed_at DESC
      LIMIT 50
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_recently_viewed_limit
AFTER INSERT ON recently_viewed
FOR EACH ROW EXECUTE FUNCTION enforce_recently_viewed_limit();
```

---

### API Endpoint Design

**Record a product view:**
```
POST /api/users/:userId/recently-viewed
Body: { "product_id": "uuid" }
```

**Get recently viewed products:**
```
GET /api/users/:userId/recently-viewed
Response:
{
  "products": [
    { "id": "...", "name": "...", "category": "...", "price": 9.99, "viewed_at": "..." }
  ]
}
```

**Flow:**
1. User views a product → `POST` is called
2. Backend writes to Redis sorted set and upserts to PostgreSQL
3. Homepage calls `GET` → backend reads from Redis first, falls back to PostgreSQL if Redis is empty

---

## Part C — Orders Table at 10 Million Rows

### 1. Improve Query Performance

**Add targeted indexes:**
```sql
CREATE INDEX idx_orders_user_id_status      ON orders (user_id, status);
CREATE INDEX idx_orders_created_at_status   ON orders (created_at, status);
```

**Use EXPLAIN ANALYZE to find slow queries:**
```sql
EXPLAIN ANALYZE
SELECT * FROM orders WHERE user_id = '...' AND status = 'completed';
```

**Partition the table by date range** so queries only scan the current month's partition instead of all 10 million rows (see partitioning example in Part A).

---

### 2. Archive Old Data While Keeping It Accessible

Create an archive table with the same structure:
```sql
CREATE TABLE orders_archive (LIKE orders INCLUDING ALL);
```

Move old records (e.g. orders older than 1 year) to the archive:
```sql
WITH moved AS (
  DELETE FROM orders
  WHERE created_at < NOW() - INTERVAL '1 year'
  RETURNING *
)
INSERT INTO orders_archive SELECT * FROM moved;
```

Create a unified view so application code does not need to change:
```sql
CREATE VIEW orders_all AS
  SELECT * FROM orders
  UNION ALL
  SELECT * FROM orders_archive;
```

Schedule this as a nightly job (e.g. pg_cron) to keep the main table lean.

---

### 3. Minimal Downtime During Optimization

**Create indexes concurrently** — does not lock the table:
```sql
CREATE INDEX CONCURRENTLY idx_orders_created_at ON orders (created_at);
```

**Archive in small batches** — avoid locking the table for too long:
```sql
-- Run in a loop, 1000 rows at a time
DELETE FROM orders
WHERE id IN (
  SELECT id FROM orders
  WHERE created_at < NOW() - INTERVAL '1 year'
  LIMIT 1000
);
```

**Use a blue-green deployment** when making schema changes:
1. Apply changes to a copy of the database
2. Test against the copy
3. Switch traffic over — rollback is just switching back

**General approach:**
- Never run large `ALTER TABLE` or bulk deletes directly on production during peak hours
- Always test migrations on a staging environment with production-sized data first
- Use `pg_repack` to reclaim space and reorder tables without locking
