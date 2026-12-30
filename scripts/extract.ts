import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";

const Paper = z.object({
  subject: z.object({
    code: z.string().min(1),
    name: z.string().min(1),
    semester: z.number().int().min(1).max(8),
  }),
  paper: z.object({
    year: z.number().int().min(1970).max(2100),
    examType: z.string().default("end-term"),
    fileUrl: z.url().nullish(),
  }),
  branches: z.array(z.object({ branch: z.string().min(1) })).min(1),
  questions: z
    .array(
      z.object({
        number: z.string().min(1),
        text: z.string().min(1),
        marks: z.string().min(1),
      }),
    )
    .default([]),
});

async function main() {
  const path = process.argv[2];
  const data = await readFile(path);

  const { output } = await generateText({
    model: google("gemini-3.5-flash-lite"),
    output: Output.object({ schema: Paper }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Copy the text exactly as it is printed, \
                                 and return null if you can't read something.\
                                 If there are more than one papers, \
                                 just return the text of the first one.",
          },
          { type: "file", data, mediaType: "application/pdf" },
        ],
      },
    ],
  });

  console.log(output);
  await writeFile("scripts/paper-output.json", JSON.stringify(output, null, 2) + '\n', 'utf8');
}

main();
