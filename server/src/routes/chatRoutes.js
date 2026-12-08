import { Router } from "express";
import { getChat, sendChatMessage } from "../controllers/chatController.js";

const router = Router();
router.get("/", getChat);
router.post("/", sendChatMessage);
export default router;
