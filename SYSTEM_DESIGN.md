# Notification Service — System Design

---

## A. Architecture Design

### High-Level System Diagram

```
[Client: Web / Mobile / Internal]
             |
             v
       [API Gateway]
     - Check auth & rate limits
     - Block duplicate requests
             |
             v
    [Notification API]
     - Save notification to DB
     - Put it in the queue
             |
       ______+______
      |             |
  (now)        (scheduled)
      |             |
      v             v
  [Kafka Queue]  [Scheduler]
  - email lane   - Holds future notifications
  - sms lane     - Releases them at the right time
  - push lane         |
  - in-app lane  -----+
      |
      v
 [Dispatchers] — one per channel
  - Email  → AWS SES / SendGrid
  - SMS    → Twilio
  - Push   → FCM / APNs
  - In-App → WebSocket / DB
      |
      v
 [Status Tracker]
  - Mark as DELIVERED or FAILED
  - If failed → retry
  - Too many failures → Dead Letter Queue
      |
      v
 [PostgreSQL DB]        [Redis]
  - All notifications    - Duplicate prevention
  - Delivery history     - Scheduled jobs
  - User preferences     - Rate limiting
```

---

### Key Components

| Component | What it does |
|---|---|
| **API Gateway** | Checks auth, blocks duplicates, limits request rate |
| **Notification API** | Saves the notification and puts it in the queue |
| **Scheduler** | Holds future notifications and releases them on time |
| **Dispatchers** | Send notifications via email, SMS, push, or in-app |
| **Status Tracker** | Records success or failure, triggers retries |
| **Dead Letter Queue** | Stores notifications that failed after all retries |

---

### Database Schema

```sql
-- Stores every notification request
CREATE TABLE notifications (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unique_key   VARCHAR(255) UNIQUE,   -- prevents duplicate sends
    user_id      UUID NOT NULL,
    channel      VARCHAR(20) NOT NULL,  -- email | sms | push | in_app
    status       VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    priority     SMALLINT NOT NULL DEFAULT 5,
    subject      TEXT,
    body         TEXT NOT NULL,
    metadata     JSONB,
    scheduled_at TIMESTAMPTZ,
    sent_at      TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Stores every send attempt
CREATE TABLE delivery_attempts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID NOT NULL REFERENCES notifications(id),
    attempt_number  SMALLINT NOT NULL,
    status          VARCHAR(20) NOT NULL,  -- SUCCESS | FAILURE
    error_code      VARCHAR(50),
    error_message   TEXT,
    attempted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Stores user contact info and preferences
CREATE TABLE user_preferences (
    user_id         UUID PRIMARY KEY,
    email           VARCHAR(255),
    phone_number    VARCHAR(20),
    push_tokens     JSONB,
    active_channels VARCHAR(20)[] DEFAULT '{"email","sms","push","in_app"}',
    hours_started   TIME,
    hours_ended     TIME,
    timezone        VARCHAR(50) DEFAULT 'UTC',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reusable message templates
CREATE TABLE notification_templates (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(100) UNIQUE NOT NULL,
    channel    VARCHAR(20) NOT NULL,
    subject    TEXT,
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications that failed after all retries
CREATE TABLE dead_letter_queue (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID NOT NULL REFERENCES notifications(id),
    reason          TEXT,
    payload         JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ,
    resolved_by     VARCHAR(100)
);
```

---

### Technology Stack

| Layer | Tool | Why |
|---|---|---|
| **API** | Node.js (Fastify) or Go | Fast, handles many requests at once |
| **Queue** | Apache Kafka | Reliable, handles high volume, replayable |
| **Scheduler** | Redis | Fast and simple for timed jobs |
| **Database** | PostgreSQL | Reliable, good for structured data |
| **Cache** | Redis | Prevents duplicates, handles rate limits |
| **Email** | AWS SES + SendGrid (backup) | Cheap at scale, reliable delivery |
| **SMS** | Twilio + AWS SNS (backup) | Best coverage, easy to use |
| **Push** | FCM + APNs | Covers Android, iOS, and web |
| **Hosting** | Kubernetes | Auto-scales workers when load increases |
| **Monitoring** | Prometheus + Grafana | Tracks errors, delivery rates, and lag |

---

### Reliability

**Retry schedule (if delivery fails):**
```
Attempt 1: right away
Attempt 2: 1 minute later
Attempt 3: 5 minutes later
Attempt 4: 30 minutes later
Attempt 5: 2 hours later
→ Still failing? → Move to Dead Letter Queue, alert the team
```

**Other safeguards:**
- **Duplicate prevention** — same `unique_key` within 24h is rejected
- **Provider fallback** — if SES is down, switch to SendGrid automatically
- **Circuit breaker** — stops calling a broken provider, waits for it to recover
- **No message loss** — Kafka only marks a message as done after it's fully processed

---

## B. Scalability & Performance

### Growing from 100K to 1M+ per Day

| Volume | Avg Rate | What to do |
|---|---|---|
| 100K/day | ~1/sec | 2–4 worker pods per channel |
| 1M/day | ~12/sec | Add more Kafka partitions, scale up workers |
| 10M/day | ~115/sec | Add DB read replicas, split by priority |

**Key steps:**
1. Add more Kafka partitions to allow more workers to run in parallel
2. Workers auto-scale based on queue backlog (via Kubernetes + KEDA)
3. Split DB reads and writes — writes go to main DB, reads go to replicas
4. Archive old notifications (90+ days) to cheap storage (S3)
5. Use separate queues for HIGH vs LOW priority — urgent alerts never get blocked by bulk messages

---

### Handling Traffic Spikes (50K in 5 minutes)

Kafka acts as a buffer — it absorbs the spike instantly, and workers drain it at a steady pace.

- Workers auto-scale within 30–60 seconds when the queue grows
- Always keep at least 2 workers per channel running (no cold start delay)
- High priority notifications always go first
- Workers respect provider rate limits to avoid getting blocked

---

### High Availability

- Deployed across 3 data centers — if one goes down, others take over
- Kafka keeps 3 copies of every message — no data loss if a server dies
- Database has automatic failover (~30 seconds)
- Unhealthy workers are removed and replaced automatically
- Each channel works independently — if push is down, email still works

**Targets:**
- 99.9% uptime for the API
- 99.5% of notifications delivered within 60 seconds of schedule
- 99.99% no data loss for accepted notifications

---

## C. Trade-offs

### 1. Build In-House vs. Use a Third-Party (SendGrid, Twilio)

| | In-House | Third-Party |
|---|---|---|
| **Cost** | High start cost to build,  long run system affortable  | Cheap to start, expensive at charging daily scale  |
| **Speed** | Weeks to build | Ready in days |
| **Control** | Full control | Limited options |
| **Deliverability** | Yourself manage it | Provider handles it |
| **Data privacy** | Stays in your system | May leave your infrastructure |

**Decision:** Use third-party providers (SES, Twilio, FCM) for actual sending — they handle the hard parts like email reputation and carrier deals. Build the orchestration layer (scheduling, routing, retries) in-house for full control.

---

### 2. SQL vs. NoSQL

| | SQL (PostgreSQL) | NoSQL (DynamoDB) |
|---|---|---|
| **Database Type** | Relational Database (RDBMS)| NoSQL |
| **Flexibility** | Fixed structure | Flexible, schema-free |
| **Data Structure** | Easy with SQL | Needs extra tools |
| **Queries** | SQL (Structured Query Language) |  No traditional SQL (uses API-based queries) |
| **Reliability** | Strong consistency | Eventually consistent |
| **Write speed** | Good for our scale | Better for extreme scale |
| **Analytics** | Easy with SQL | Needs extra tools |

**Decision:** PostgreSQL. Our volume (1M/day = ~12 writes/sec) is easy for PostgreSQL. Strong consistency matters — we must never send the same notification twice.

---

### 3. Synchronous vs. Asynchronous

| | Sync | Async (chosen) |
|---|---|---|
| **Response** | Wait for delivery | Instant acknowledgement |
| **Throughput** | Limited by provider speed | Queue handles bursts |
| **Failure handling** | Caller sees error directly | System retries automatically |
| **Complexity** | Simple | Needs queue + workers |

**Decision:** Async. Sending a notification can take 200ms–2s due to external providers. Blocking the caller that long limits throughput and breaks under spikes. With async, the API responds in under 10ms and the queue handles the rest.

---

## Summary

The system uses a **queue-based design** where:
1. The API accepts requests fast and puts them in a queue
2. Workers pick up jobs from the queue and send via the right channel
3. Failed jobs are retried automatically, then flagged for review
4. Everything scales by adding more workers — no redesign needed

This handles 100K/day today and 1M+/day with simple scaling.
