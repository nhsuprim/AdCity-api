# API — Admin & Staff Auth

Express 4 · TypeScript · Prisma 5.22 · MongoDB Atlas · Zod · JWT (httpOnly cookie) · OTP (nodemailer) · bcrypt · multer + sharp + Cloudinary

## চালানো

```bash
npm install
cp .env.example .env        # DATABASE_URL, JWT secret, SMTP বসান
npx prisma generate
npx prisma db push          # MongoDB-তে collection/index তৈরি
npm run seed                # permission sync + প্রথম Super Admin
npm run dev                 # http://localhost:5000
```

> SMTP না দিলে development-এ OTP terminal-এ print হবে (`📧 [DEV EMAIL]`)।

## Endpoints (`/api/v1`)

### Auth `/auth`
| Method | Path | Access | কাজ |
|---|---|---|---|
| POST | `/login` | Public | email + password → OTP email |
| POST | `/verify-otp` | Public | email + otp → cookie-তে token |
| POST | `/resend-otp` | Public | `{ email, purpose: LOGIN \| RESET_PASSWORD }` |
| POST | `/forgot-password` | Public | email → reset OTP |
| POST | `/reset-password` | Public | email + otp + newPassword |
| POST | `/refresh-token` | Cookie | নতুন access + refresh (rotation) |
| POST | `/logout` | Cookie | session বাতিল + cookie মোছা |
| GET | `/me` | Login | profile + permissions |
| PATCH | `/me` | Login | নিজের name/phone |
| PATCH | `/change-password` | Login | currentPassword + newPassword |

### Roles `/roles`
| Method | Path | Permission |
|---|---|---|
| GET | `/permissions` | ROLE_VIEW |
| GET | `/options` | ROLE_VIEW / STAFF_CREATE / STAFF_UPDATE (যেকোনো একটা) |
| GET | `/`, `/:id` | ROLE_VIEW |
| POST | `/` | ROLE_CREATE |
| PATCH | `/:id` | ROLE_UPDATE |
| DELETE | `/:id` | ROLE_DELETE |

### Staff `/users`
| Method | Path | Permission |
|---|---|---|
| GET | `/stats` | DASHBOARD_VIEW |
| GET | `/?search=&status=&roleId=&page=&limit=` | STAFF_VIEW |
| GET | `/:id` | STAFF_VIEW |
| POST | `/` | STAFF_CREATE |
| PATCH | `/:id` | STAFF_UPDATE |
| PATCH | `/:id/status` | STAFF_UPDATE |
| PATCH | `/:id/reset-password` | STAFF_UPDATE |
| DELETE | `/:id` | STAFF_DELETE |

### শ্রেণীভুক্ত বিজ্ঞাপন `/classified-ads`
| Method | Path | Access | কাজ |
|---|---|---|---|
| GET | `/?language=BN\|EN` | Public | active সব (sortOrder অনুযায়ী) |
| GET | `/slug/:slug` | Public | একটা (detail page) |
| GET | `/admin/all?search=&language=&status=ACTIVE\|INACTIVE` | CLASSIFIED_AD_VIEW | hidden সহ সব |
| GET | `/:id` | CLASSIFIED_AD_VIEW | |
| POST | `/` | CLASSIFIED_AD_CREATE | multipart: `data` (JSON) + `image` (ঐচ্ছিক) |
| PATCH | `/:id` | CLASSIFIED_AD_UPDATE | multipart; `removeImage: true` দিলে ছবি মুছবে |
| PATCH | `/:id/status` | CLASSIFIED_AD_UPDATE | `{ isActive }` |
| DELETE | `/:id` | CLASSIFIED_AD_DELETE | Cloudinary-র ছবিসহ মুছে |

`data` JSON: `{ title, description, language: "BN"|"EN", slug?, sortOrder?, isActive? }`
— description-এ প্রতি লাইনে একটা নমুনা। slug না দিলে title থেকে বাংলা slug তৈরি হয় (`বাড়ি-ভাড়া`)।

যেকোনো পরিবর্তনের পর backend frontend-এর `/api/revalidate` ডাকে (`REVALIDATE_SECRET` দুই জায়গায় একই হতে হবে) — site-এ সাথে সাথে নতুন লেখা দেখায়।

## নিরাপত্তার নিয়ম
- `SUPER_ADMIN` সব পারে; `STAFF` শুধু তার role-এর permission।
- Staff নিজের চেয়ে বেশি permission-ওয়ালা role কাউকে দিতে / বানাতে পারবে না।
- নিজের role নিজে edit, নিজেকে block/delete, super admin-কে edit — কোনোটাই করা যাবে না।
- Block করলে, password বদলালে বা reset করলে পুরনো session সাথে সাথে বাতিল।
- OTP: ৬ সংখ্যা, ৫ মিনিট মেয়াদ, ৫ বার ভুল হলে বাতিল, ৬০ সেকেন্ড পর resend।
- Refresh token rotation: পুরনো token আবার এলে (চুরির লক্ষণ) session বাতিল।

## নতুন permission যোগ করা
`src/app/shared/permissions.ts`-এ যোগ করে `npm run seed` চালান।
