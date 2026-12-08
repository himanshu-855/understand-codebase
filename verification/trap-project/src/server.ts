import express from "express";
import { ordersRouter } from "./routes/orders";

const app = express();
app.use("/orders", ordersRouter);
app.listen(Number(process.env.PORT ?? 3000));
