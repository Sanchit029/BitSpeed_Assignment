import express from "express";
import dotenv from "dotenv";
import identifyRouter from "./routes/identify";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Parse JSON request bodies
app.use(express.json());

// Health check endpoint
app.get("/", (_req, res) => {
  res.json({ status: "healthy", message: "Bitespeed Identity Reconciliation Service" });
});

// Identity reconciliation endpoint
app.use("/identify", identifyRouter);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
