# TaskM — Task Management System

A full-stack task manager with a REST API backend and React dashboard frontend.

---

## API Testing (Postman)

A ready-made Postman collection is available with all endpoints pre-configured:

[Open Postman Collection](https://www.postman.com/lively-zodiac-442017/workspace/taskmanagement/collection/22611836-c098b42a-6cbb-4331-9431-e060bd4d0882?action=share&source=copy-link&creator=22611836)

---

## database schema located
backend/prisma/schema.prisma

## Part 1 — How to Run Locally

### Requirements
- Node.js v18+
- PostgreSQL installed and running

### Backend

```bash
cd backend
npm install
npm run dev
```

Server runs at: `http://localhost:5000`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

App runs at: `http://localhost:5173`

---

## Part 2 — Environment Variables

Create a `.env` file inside the `backend/` folder:

```bash
cp backend/.env.example backend/.env
```

Then open `.env` and fill in your values:

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/taskm_db"
JWT_SECRET="any-long-random-string"
JWT_EXPIRES_IN="7d"
PORT=5000
NODE_ENV=development
```

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Your PostgreSQL connection string |
| `JWT_SECRET` | Yes | Secret key used to sign login tokens |
| `JWT_EXPIRES_IN` | No | How long tokens last (default: `7d`) |
| `PORT` | No | Port for the API server (default: `5000`) |
| `NODE_ENV` | No | Set to `development` or `production` |

---

## Part 3 — Database Setup

Run these commands from the `backend/` folder:

```bash
# 1. Create the tables
npm run db:migrate

# 2. Generate the Prisma client
npm run db:generate

# 3. (Optional) Add demo data
npm run db:seed
```

After seeding you can log in with:
- **Email:** `demo@taskm.com`
- **Password:** `password123`

To open a visual database browser:

```bash
npm run db:studio
```

---

## Part 4 — Technology Choices

### Backend

| Technology | Why |
|---|---|
| **Node.js + Express** | Simple, fast, and widely used for REST APIs |
| **PostgreSQL** | Reliable relational database, good fit for structured data |
| **Prisma ORM** | Easy database migrations, readable queries, less boilerplate |
| **JWT** | Stateless auth — no need to store sessions on the server |
| **bcryptjs** | Secure password hashing before storing in the database |
| **express-validator** | Clean input validation on all routes |

### Frontend

| Technology | Why |
|---|---|
| **React 18** | Component-based UI, large ecosystem |
| **Vite** | Much faster than Create React App for development |
| **Tailwind CSS** | Quick styling without writing separate CSS files |
| **React Router v6** | Simple client-side navigation between pages |
| **Axios** | Easy HTTP requests with built-in token injection via interceptors |
