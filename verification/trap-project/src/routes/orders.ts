import { Router } from "express";
import { OrderService } from "../services/orderService";

export const ordersRouter = Router();
const service = new OrderService();

ordersRouter.post("/", (req, res) => {
  res.json(service.createOrder(req.body.items));
});
