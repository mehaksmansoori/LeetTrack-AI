// Never return/log provider error messages: they can contain key fragments or request input.
export const describeChatFailure = (error, { stage = "provider", timedOut = false } = {}) => {
  const code = error?.code || error?.error?.code;
  const status = Number(error?.status || 0);
  const result = (code, message, status = 503) => ({ code, message, status });

  if (stage === "context" || stage === "save") {
    return result("CHAT_STORAGE_ERROR", "Chat history could not be loaded or saved. Please retry shortly.");
  }
  if (code === "insufficient_quota" || code === "billing_hard_limit_reached") {
    return result("AI_QUOTA_EXHAUSTED", "The AI account has no available API quota. The app owner needs to check the OpenAI project's billing, credits, and spending limits.");
  }
  if (status === 401 || code === "invalid_api_key") {
    return result("AI_AUTH_ERROR", "OpenAI rejected the app's API key. The app owner needs to update OPENAI_API_KEY in Vercel's Production environment and redeploy.");
  }
  if (status === 403) {
    return result("AI_ACCESS_DENIED", "The AI project does not have permission for this request. The app owner needs to check API key permissions and model access.");
  }
  if (status === 404 || code === "model_not_found") {
    return result("AI_MODEL_UNAVAILABLE", "The configured AI model is unavailable to this project. The app owner needs to check OPENAI_MODEL and model access, then redeploy.");
  }
  if (status === 429 || code === "rate_limit_exceeded") {
    return result("AI_RATE_LIMITED", "The AI service is receiving too many requests. Please wait a moment and try again.", 429);
  }
  if (timedOut || status === 408 || ["APIConnectionTimeoutError", "AbortError", "APIUserAbortError"].includes(error?.name)) {
    return result("AI_TIMEOUT", "The AI reply took too long. Please try a shorter question or retry shortly.", 504);
  }
  if (code === "response_limit") {
    return result("AI_RESPONSE_LIMIT", "The AI reply exceeded its response limit. Try asking for a shorter explanation or one step at a time.");
  }
  if (status === 400 || status === 422) {
    return result("AI_REQUEST_CONFIG_ERROR", "The AI service rejected the request settings. The app owner needs to check the configured model's supported parameters.");
  }
  if (status >= 500 || error?.name === "APIConnectionError") {
    return result("AI_SERVICE_UNAVAILABLE", "The AI service is temporarily unreachable. Please retry shortly.");
  }
  return result("AI_REPLY_FAILED", "The AI reply was interrupted. Please retry. If it continues, report code AI_REPLY_FAILED to the app owner.");
};

export const streamFailure = (event) => {
  const error = new Error("AI stream did not complete.");
  const providerError = event.response?.error || event.error || event;
  error.code = event.type === "response.incomplete" && event.response?.incomplete_details?.reason === "max_output_tokens"
    ? "response_limit"
    : providerError.code;
  return error;
};
