const text = await page.evaluate(
  () => document.querySelector("[data-final-response]")?.innerText || "",
);
await files.write("review-response.md", text, "utf8");
console.log(JSON.stringify({ chars: text.length }));
return text.length;
