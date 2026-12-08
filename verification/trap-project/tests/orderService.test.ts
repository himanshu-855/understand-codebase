import { OrderService } from "../src/services/orderService";

test("creates an order", () => {
  new OrderService().createOrder([{ price: 2 }]);
});
