# Backend Setup Instructions

## Prerequisites
- Node.js installed
- PostgreSQL database (Neon.tech)

## Installation

1. **Navigate to backend folder:**
```bash
cd backend
```

2. **Install dependencies:**
```bash
npm install
```

3. **Environment Setup:**
The `.env` file is already configured with your Neon database URL.

4. **Start the server:**
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

The server will start on `http://localhost:3000`

## Testing the API

### Health Check
```bash
curl http://localhost:3000/health
```

### Test Database Connection
The database will auto-initialize when the server starts. Check the console for:
```
✅ Database schema initialized
🚀 PennyLog API server running on port 3000
```

## API Endpoints

- `GET /health` - Health check
- `GET /api/expenses` - Get all expenses
- `POST /api/expenses` - Create expense
- `PUT /api/expenses/:id` - Update expense
- `DELETE /api/expenses/:id` - Delete expense
- `POST /api/expenses/sync` - Bulk sync expenses

## Deployment

For production, deploy to services like:
- **Heroku**: `git push heroku main`
- **Railway**: Connect your Git repo
- **Vercel**: Deploy as serverless functions
- **AWS EC2**: Traditional server deployment

Update the `API_BASE_URL` in `src/utils/apiConfig.ts` with your production URL.

## Mobile App Configuration

1. **For local development:**
   - Make sure your mobile device/emulator can reach `localhost:3000`
   - For physical devices, use your computer's IP address
   - Update `src/utils/apiConfig.ts`:
     ```typescript
     export const API_BASE_URL = 'http://YOUR_IP_ADDRESS:3000/api';
     ```

2. **For production:**
   - Deploy backend to a cloud service
   - Update `API_BASE_URL` with production URL

## Features

✅ **Automatic Sync**
- App syncs on startup
- Background sync when adding/deleting expenses
- Manual sync button available

✅ **Offline-First**
- All data stored locally first
- Syncs when internet available
- Works completely offline

✅ **Conflict Resolution**
- Server data takes precedence
- Local-only items preserved during merge

## Troubleshooting

**Port already in use:**
```bash
# Change PORT in .env file or:
PORT=3001 npm start
```

**Database connection failed:**
- Check your Neon database is active
- Verify DATABASE_URL in .env
- Ensure SSL is enabled

**Can't connect from mobile:**
- Use computer's IP instead of localhost
- Ensure firewall allows port 3000
- Check both devices on same network
