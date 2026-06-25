import { createApp } from "./app.js";
import { config } from "./config.js";

const app = createApp();

app.listen(config.port, () => {
  console.log(`Backend listening on http://127.0.0.1:${config.port}`);
  console.log(`LLM provider: ${config.llmProvider}`);
  console.log(`ML service: ${config.mlServiceUrl}`);
});
