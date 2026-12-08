import mongoose from "mongoose";

const chatSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  messages: [{
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 24000 },
    createdAt: { type: Date, default: Date.now }
  }],
  busyUntil: { type: Date, default: () => new Date(0) },
  nextRequestAt: { type: Date, default: () => new Date(0) }
}, { timestamps: true });

export const Chat = mongoose.model("Chat", chatSchema);
