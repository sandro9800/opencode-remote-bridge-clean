export function output(result) {
  return {content:[{type:"text", text:typeof result === "string" ? result : JSON.stringify(result, null, 2)}]};
}
