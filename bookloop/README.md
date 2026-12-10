# ReBook – Sustainable Book Marketplace

ReBook is a full-stack sustainable second-hand book marketplace enabling users to buy and sell pre-loved books, capture photos directly with their device camera or gallery, verify listings through an Administrator approval workflow, and manage doorstep delivery with Cash on Delivery (COD) or GPay/UPI QR payment at delivery.

## Key Modules & Roles

1. **Buyer**: Search & filter approved books, manage wishlist and cart, place Pay-on-Delivery orders (Cash or GPay/UPI), track deliveries, cancel eligible orders, and review delivered books.
2. **Seller**: List books using live **Camera Capture** (`getUserMedia`) or **Gallery Upload**, edit/resubmit rejected listings, prepare incoming orders for pickup, and monitor commission & settlements.
3. **Delivery Partner**: Apply publicly via the **Delivery Partner Portal** (requires Administrator approval before sign-in), view assigned seller pickup and buyer delivery details, update delivery milestones, generate authorized **ReBook UPI QR** codes, verify payments, and confirm doorstep delivery.
4. **Administrator**: One-time first-run Admin setup (no hardcoded credentials), platform analytics, book listing approvals/rejections, delivery partner application approvals, courier assignment, payment verification, seller payout settlements, and audit logs.

## Running Locally (VS Code on Windows / macOS / Linux)

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables** (optional):
   Copy `.env.example` to `.env` and customize `ADMIN_SETUP_PASSCODE` or `BOOKLOOP_UPI_ID` if desired.
3. **Start the development server** (runs Express API + SQLite + Vite on port 3000):
   ```bash
   npm run dev
   ```
4. **Initial Administrator Setup**:
   Open `http://localhost:3000` and click **Complete Initial Admin Setup** in the top banner (or **Initial Admin Setup** inside Sign In) to create your Administrator account.
5. **Run Automated End-to-End Tests**:
   ```bash
   npm test
   ```
6. **Production Build**:
   ```bash
   npm run build
   npm start
   ```
