# Bitespeed Identity Reconciliation Service

A backend web service that identifies and consolidates customer contact information across multiple purchases. Built as part of the Bitespeed Backend Task.

**Live Endpoint:** `<YOUR_HOSTED_URL>/identify`

---

## Problem

Customers may use different email addresses and phone numbers across multiple purchases. This service links those different contact details back to a single customer identity.

## How It Works

The service exposes a single POST endpoint `/identify` that:

1. Accepts an email and/or phone number.
2. Searches the database for any existing contacts matching that information.
3. Links contacts together -- the oldest contact becomes "primary" and the rest become "secondary".
4. If two previously unrelated primary contacts are linked by a new request, the newer primary is converted to secondary.
5. Returns a consolidated view of all linked contact information.

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **Framework:** Express.js
- **ORM:** Prisma
- **Database:** PostgreSQL

## Project Structure

```
src/
  index.ts                  - Express server setup and entry point
  config/
    database.ts             - Prisma client configuration
  routes/
    identify.ts             - POST /identify route handler
  services/
    contact.service.ts      - Core identity reconciliation logic
prisma/
  schema.prisma             - Database schema (Contact model)
```

## Setup and Run Locally

### Prerequisites

- Node.js (v18 or higher)
- A PostgreSQL database (local or hosted)

### Steps

1. Clone the repository:
   ```bash
   git clone <repo-url>
   cd bitespeed
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file in the root directory:
   ```
   DATABASE_URL="postgresql://username:password@localhost:5432/bitespeed?schema=public"
   ```

4. Run database migrations:
   ```bash
   npx prisma migrate deploy
   ```

5. Start the server:
   ```bash
   npm run build
   npm start
   ```

   For development with auto-reload:
   ```bash
   npm run dev
   ```

The server will start on port 3000 (or the port specified in the `PORT` environment variable).

## API

### POST /identify

Identifies and consolidates contact information.

**Request Body:**
```json
{
  "email": "example@email.com",
  "phoneNumber": "1234567890"
}
```

Both fields are optional, but at least one must be provided.

**Response:**
```json
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["primary@email.com", "secondary@email.com"],
    "phoneNumbers": ["1234567890", "0987654321"],
    "secondaryContactIds": [2, 3]
  }
}
```

- `primaryContatctId` -- ID of the primary contact.
- `emails` -- all emails in the contact cluster, primary's email listed first.
- `phoneNumbers` -- all phone numbers in the cluster, primary's number listed first.
- `secondaryContactIds` -- IDs of all secondary contacts.

### GET /

Health check endpoint. Returns:
```json
{
  "status": "healthy",
  "message": "Bitespeed Identity Reconciliation Service"
}
```

## Deployment

This project is configured for deployment on Render (or similar platforms).

1. Push the code to GitHub.
2. Create a new Web Service on Render linked to the repository.
3. Set the build command to `npm install && npm run build`.
4. Set the start command to `npm start`.
5. Add the `DATABASE_URL` environment variable pointing to your PostgreSQL database.
6. Render offers free PostgreSQL databases that work well for this project.

## Database Schema

The `Contact` table:

| Column         | Type      | Description                                      |
|----------------|-----------|--------------------------------------------------|
| id             | Int       | Auto-incrementing primary key                    |
| phoneNumber    | String?   | Customer phone number (nullable)                 |
| email          | String?   | Customer email address (nullable)                |
| linkedId       | Int?      | ID of the primary contact this is linked to      |
| linkPrecedence | String    | Either "primary" or "secondary"                  |
| createdAt      | DateTime  | When the record was created                      |
| updatedAt      | DateTime  | When the record was last updated                 |
| deletedAt      | DateTime? | Soft delete timestamp (nullable)                 |
