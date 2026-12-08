export const FLOWS = [
  { name: "Place an order", steps: [
    { title: "Customer checks out", text: "The cart panel sends the order.", file: "src/ui/CartPanel.tsx" },
    { title: "Order is accepted", text: "The request is checked.", file: "src/api/orders.ts" },
    { title: "Payment is taken", text: "If it fails, nothing is saved.", file: "src/services/payments.ts" },
    { title: "Receipt is sent", text: "The customer gets an email.", file: "src/services/notify.ts" } ] },
  { name: "Browse the menu", steps: [
    { title: "Customer opens the menu", text: "The page asks for dishes.", file: "src/ui/MenuPage.tsx" },
    { title: "Menu is requested", text: "The route answers.", file: "src/api/menu.ts" },
    { title: "Prices are read", text: "Dishes come from storage.", file: "src/store/menu.ts" } ] },
];
