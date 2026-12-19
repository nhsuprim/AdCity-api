// সব permission এক জায়গায় (source of truth)।
// Server চালু হলেই এগুলো DB-র Permission collection-এ sync হয় (utils/syncPermissions.ts) —
// নতুন permission যোগ করলে শুধু server restart, তারপর Admin → Roles থেকে যেকোনো role-এ দিন।

export const PERMISSION_LIST = [
    // Dashboard
    { key: "DASHBOARD_VIEW", name: "View dashboard", group: "Dashboard" },

    // Role
    { key: "ROLE_VIEW", name: "View roles", group: "Role" },
    { key: "ROLE_CREATE", name: "Create role", group: "Role" },
    { key: "ROLE_UPDATE", name: "Update role", group: "Role" },
    { key: "ROLE_DELETE", name: "Delete role", group: "Role" },

    // Staff
    { key: "STAFF_VIEW", name: "View staff", group: "Staff" },
    { key: "STAFF_CREATE", name: "Create staff", group: "Staff" },
    { key: "STAFF_UPDATE", name: "Update staff", group: "Staff" },
    { key: "STAFF_DELETE", name: "Delete staff", group: "Staff" },

    // Sample Ad (নমুনা বিজ্ঞাপন)
    { key: "SAMPLE_AD_VIEW", name: "View sample ads", group: "Sample Ad" },
    { key: "SAMPLE_AD_CREATE", name: "Create sample ad", group: "Sample Ad" },
    { key: "SAMPLE_AD_UPDATE", name: "Update sample ad", group: "Sample Ad" },
    { key: "SAMPLE_AD_DELETE", name: "Delete sample ad", group: "Sample Ad" },

    // Newspaper
    { key: "NEWSPAPER_VIEW", name: "View newspapers", group: "Newspaper" },
    { key: "NEWSPAPER_CREATE", name: "Create newspaper", group: "Newspaper" },
    { key: "NEWSPAPER_UPDATE", name: "Update newspaper", group: "Newspaper" },
    { key: "NEWSPAPER_DELETE", name: "Delete newspaper", group: "Newspaper" },

    // Classified Order (জমা দেওয়া বিজ্ঞাপন)
    { key: "CLASSIFIED_ORDER_VIEW", name: "View classified orders", group: "Classified Order" },
    { key: "CLASSIFIED_ORDER_CREATE", name: "Create classified order (admin)", group: "Classified Order" },
    { key: "CLASSIFIED_ORDER_UPDATE", name: "Update classified orders", group: "Classified Order" },
    { key: "CLASSIFIED_ORDER_FILE_DELETE", name: "Delete order files (Recycle Bin)", group: "Classified Order" },

    // Business Order (অফিস/staff-এর নেওয়া অর্ডার) — key আগের মতো, যাতে আগের role-গুলো ঠিক থাকে
    { key: "AD_ORDER_VIEW", name: "View business orders", group: "Business Order" },
    { key: "AD_ORDER_CREATE", name: "Create business order", group: "Business Order" },
    { key: "AD_ORDER_UPDATE", name: "Update business order", group: "Business Order" },
    { key: "AD_ORDER_DELETE", name: "Delete business order", group: "Business Order" },
    { key: "AD_ORDER_MODULE_MANAGE", name: "Manage modules (Highcourt, Bank…)", group: "Business Order" },

    // Staff bonus (Business Order-এ staff-এর পাওনা)
    { key: "STAFF_BONUS_VIEW", name: "View staff commission", group: "Staff Commission" },
    { key: "STAFF_BONUS_MANAGE", name: "Set staff commission and record payments", group: "Staff Commission" },

    // Office খরচ
    { key: "EXPENSE_VIEW", name: "View office expenses", group: "Office Expense" },
    { key: "EXPENSE_MANAGE", name: "Add / edit office expenses and categories", group: "Office Expense" },

    // Bill (Business Order থেকে)
    { key: "DISPLAY_ORDER_VIEW", name: "View display orders", group: "Display Order" },
    { key: "DISPLAY_ORDER_UPDATE", name: "Update display orders", group: "Display Order" },
    { key: "DISPLAY_ORDER_DELETE", name: "Delete display orders", group: "Display Order" },

    { key: "BILL_VIEW_ALL", name: "See all bills (list, report, delete)", group: "Bill" },
    { key: "BILL_MANAGE", name: "Create / edit / print bills", group: "Bill" },
    { key: "BILL_SETUP", name: "Bill setup (captions, pages, rates, companies, VAT/AIT)", group: "Bill" },

    // Website (home-এর Our Clients, FAQ, About)
    { key: "WEBSITE_MANAGE", name: "Manage website (clients, FAQ, About)", group: "Website" },

    // বেতন
    { key: "SALARY_VIEW", name: "View salary", group: "Salary" },
    { key: "SALARY_MANAGE", name: "Manage employees, pay salary and advances", group: "Salary" },

    // পরের module-গুলো এভাবে যোগ হবে:
    // { key: "PRODUCT_CREATE", name: "Create product", group: "Product" },
] as const;

export type Permission = (typeof PERMISSION_LIST)[number]["key"];

export const ALL_PERMISSION_KEYS = PERMISSION_LIST.map((p) => p.key);
