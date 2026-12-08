import { saveOrder } from "../db/orderRepository";
import { formatMoney } from "@/utils/money";

export class OrderService {
  createOrder(items: { price: number }[]) {
    const total = items.reduce((sum, item) => sum + item.price, 0);
    saveOrder(total);
    return { total: formatMoney(total) };
  }
}
