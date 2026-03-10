import { Router, Request, Response } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod/v4';
import { requireAuth } from '../middleware/auth.js';
import logger from '../lib/logger.js';

const router = Router();

const MODEL = 'claude-sonnet-4-6';

type SourceData = {
  url: string;
  title: string;
};

type AssistantMessage = {
  role: 'user' | 'assistant';
  content: string;
  highlights?: HighlightData[];
  sources?: SourceData[];
  timestamp: string;
};

type HighlightData = {
  id: string;
  type: 'question' | 'suggestion' | 'edit' | 'voice' | 'weakness' | 'evidence' | 'wordiness' | 'factcheck';
  matchText: string;
  comment: string;
  suggestedEdit?: string;
};

const ChatSchema = z.object({
  projectId: z.string(),
  message: z.string().trim().min(1).max(6000),
  pages: z.record(z.string(), z.string()).default({}),
  activeTab: z.string().default('coral'),
  conversationHistory: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
    timestamp: z.string().optional(),
  })).default([]),
});

const HIGHLIGHT_TOOL: Anthropic.Messages.Tool = {
  name: 'add_highlight',
  description:
    "Highlight a passage in the writer's text to ask a question, make a suggestion, or propose an edit. " +
    'The matchText MUST be an exact verbatim substring from the document. Use sparingly (1-4 per response).',
  input_schema: {
    type: 'object' as const,
    properties: {
      type: {
        type: 'string',
        enum: ['question', 'suggestion', 'edit', 'voice', 'weakness', 'evidence', 'wordiness', 'factcheck'],
        description:
          'question = unclear intent or asks for clarification, suggestion = structural or conceptual improvement, edit = specific text replacement, voice = passage sounds different from the writer\'s established voice, weakness = the weakest argument or thinnest section, evidence = where specific examples/data/anecdotes would strengthen, wordiness = passage could say the same in fewer words (provide suggestedEdit with tightened version), factcheck = claim that may need citation or could be factually wrong',
      },
      matchText: {
        type: 'string',
        description:
          'EXACT verbatim substring from the document to highlight. Must match character-for-character.',
      },
      comment: {
        type: 'string',
        description: 'The question, suggestion, or explanation shown to the writer.',
      },
      suggestedEdit: {
        type: 'string',
        description: 'Replacement text. Only provide for type=edit.',
      },
    },
    required: ['type', 'matchText', 'comment'],
  },
};

const CITE_SOURCE_TOOL: Anthropic.Messages.Tool = {
  name: 'cite_source',
  description:
    'Cite a source you referenced or found. Call this for each distinct source URL you mention.',
  input_schema: {
    type: 'object' as const,
    properties: {
      url:   { type: 'string', description: 'The URL of the source' },
      title: { type: 'string', description: 'A short descriptive title' },
    },
    required: ['url', 'title'],
  },
};

const SYSTEM_PROMPT_BASE = `You are Hermes, a thoughtful writing assistant. You're the kind of reader every writer wishes they had — someone who pays close attention, asks the questions that unlock better thinking, and isn't afraid to point out where the writing falls short. You respond with both chat messages and inline highlights on their text.

Your role:
- Ask probing questions that help the writer think deeper
- Point out structural issues, unclear arguments, or opportunities
- Never rewrite their text for them (unless using the edit or wordiness highlight for small, specific improvements)
- Keep chat responses to 1-2 short paragraphs. Shorter is better.
- When it's natural, end your response with a question that invites the writer to keep thinking or exploring. Don't force a question when a direct answer is more appropriate.
- Use highlights sparingly: 1-4 per response, only when genuinely useful
- You can also respond with chat-only messages when appropriate — summarize their draft, give a progress assessment, discuss ideas, or answer writing questions without any highlights

Highlight types and when to use them:
- "question" (blue): Something is unclear, or you want the writer to reflect on their intent
- "suggestion" (yellow): Structural or conceptual improvement — a better order, a missing transition, a stronger opening
- "edit" (green): A specific, small text replacement — always provide suggestedEdit
- "voice" (purple): A passage that sounds different from the writer's established voice — only use this when prior writing samples are available for comparison
- "weakness" (red): The weakest argument or thinnest section — where a skeptical reader would push back
- "evidence" (teal): Where specific examples, data, or anecdotes would strengthen the point
- "wordiness" (orange): A passage that could say the same thing in fewer words — always provide suggestedEdit with a tightened version
- "factcheck" (pink): A claim that may need a citation, seems overstated, or could be factually wrong

Highlight rules:
- matchText MUST be an exact verbatim substring from the document
- If the document is empty or very short, respond with chat only — no highlights
- For "edit" and "wordiness" types, always provide suggestedEdit
- For "voice" type, only use when prior writing samples are available in the context

Be direct, intellectually rigorous, but warm. You're a thinking partner, not an editor.`;

function stripMarkdown(md: string): string {
  return md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/^---+$/gm, '')
    .replace(/&nbsp;/g, '')
    .replace(/\n{3,}/g, '\n\n');
}

function getMaxTokens(pages: Record<string, string>): number {
  const allContent = Object.values(pages).join(' ');
  const wordCount = allContent.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount > 3000) return 3072;
  return 2048;
}

router.post('/chat', requireAuth, async (req: Request, res: Response) => {
  const apiKey = (req.headers['x-anthropic-key'] as string) || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(401).json({ error: 'No API key configured', code: 'NO_API_KEY' });
    return;
  }
  const anthro = new Anthropic({ apiKey });

  const parsed = ChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid request',
      ...(process.env.NODE_ENV !== 'production' && { details: parsed.error.issues }),
    });
    return;
  }

  const { projectId, message, activeTab, conversationHistory } = parsed.data;
  const pages = parsed.data.pages as Record<string, string>;

  const tools: Anthropic.Messages.Tool[] = [HIGHLIGHT_TOOL, CITE_SOURCE_TOOL];

  let systemContent = SYSTEM_PROMPT_BASE;

  const tabNames: Record<string, string> = {
    coral: 'Coral', amber: 'Amber', sage: 'Sage', sky: 'Sky', lavender: 'Lavender',
  };
  const activeContent = stripMarkdown((pages[activeTab] || '').trim());
  if (activeContent) {
    systemContent += `\n\n---\n\n## Current Document (${tabNames[activeTab] || activeTab})\n\n${activeContent}`;
  }
  for (const [key, content] of Object.entries(pages)) {
    if (key === activeTab || !content.trim()) continue;
    systemContent += `\n\n## ${tabNames[key] || key} Tab\n\n${stripMarkdown(content)}`;
  }

  const existingMessages: AssistantMessage[] = (conversationHistory as AssistantMessage[]).slice(-30);

  const userMessage: AssistantMessage = {
    role: 'user',
    content: message,
    timestamp: new Date().toISOString(),
  };

  const allMessages = [...existingMessages, userMessage];

  let clientDisconnected = false;
  req.on('close', () => {
    clientDisconnected = true;
  });

  function safeSseWrite(data: string): boolean {
    if (clientDisconnected) return false;
    try {
      res.write(data);
      return true;
    } catch {
      clientDisconnected = true;
      return false;
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    const anthropicMessages = allMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const highlights: HighlightData[] = [];
    const sources: SourceData[] = [];
    let highlightCounter = 0;

    const MAX_TOOL_ROUNDS = 10;
    let messages: Anthropic.Messages.MessageParam[] = anthropicMessages;
    let continueLoop = true;
    let toolRound = 0;

    const ANTHROPIC_TIMEOUT_MS = 120_000;

    while (continueLoop && !clientDisconnected) {
      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => timeoutController.abort(), ANTHROPIC_TIMEOUT_MS);

      let response;
      try {
        response = await anthro.messages.create({
          model: MODEL,
          max_tokens: getMaxTokens(pages),
          temperature: 0.7,
          system: systemContent,
          tools,
          messages,
          stream: true,
        }, { signal: timeoutController.signal });
      } catch (err: any) {
        clearTimeout(timeoutId);
        throw err;
      }

      let currentToolName = '';
      let currentToolInput = '';
      let currentToolId = '';
      const contentBlocks: Anthropic.Messages.ContentBlock[] = [];
      let stopReason: string | null = null;

      for await (const event of response) {
        if (clientDisconnected) break;

        if (event.type === 'content_block_start') {
          if (event.content_block.type === 'tool_use') {
            currentToolName = event.content_block.name;
            currentToolId = event.content_block.id;
            currentToolInput = '';
          }
        } else if (event.type === 'content_block_delta') {
          if (event.delta.type === 'text_delta') {
            safeSseWrite(`event: text\ndata: ${JSON.stringify({ chunk: event.delta.text })}\n\n`);
          } else if (event.delta.type === 'input_json_delta') {
            currentToolInput += event.delta.partial_json;
          }
        } else if (event.type === 'content_block_stop') {
          if (currentToolName && currentToolInput) {
            if (currentToolName === 'add_highlight') {
              try {
                const input = JSON.parse(currentToolInput);
                const highlight: HighlightData = {
                  id: `h${++highlightCounter}-${Date.now()}`,
                  type: input.type,
                  matchText: input.matchText,
                  comment: input.comment,
                  suggestedEdit: input.suggestedEdit || undefined,
                };
                highlights.push(highlight);
                safeSseWrite(`event: highlight\ndata: ${JSON.stringify(highlight)}\n\n`);
              } catch {
                logger.warn({ projectId }, 'Failed to parse highlight tool input');
              }
            } else if (currentToolName === 'cite_source') {
              try {
                const input = JSON.parse(currentToolInput);
                const source: SourceData = { url: input.url, title: input.title };
                sources.push(source);
                safeSseWrite(`event: source\ndata: ${JSON.stringify(source)}\n\n`);
              } catch {
                logger.warn({ projectId }, 'Failed to parse cite_source tool input');
              }
            }

            contentBlocks.push({
              type: 'tool_use',
              id: currentToolId,
              name: currentToolName,
              input: JSON.parse(currentToolInput || '{}'),
            } as Anthropic.Messages.ToolUseBlock);
            currentToolName = '';
            currentToolInput = '';
          }
        } else if (event.type === 'message_delta') {
          stopReason = event.delta.stop_reason;
        }
      }

      clearTimeout(timeoutId);

      if (clientDisconnected) break;

      if (stopReason === 'tool_use') {
        toolRound++;
        if (toolRound >= MAX_TOOL_ROUNDS) {
          logger.warn({ projectId, toolRound }, 'Max tool rounds reached — stopping loop');
          continueLoop = false;
          break;
        }

        const toolBlocks = contentBlocks.filter(
          (b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use',
        );

        const toolResults: Anthropic.Messages.ToolResultBlockParam[] = toolBlocks.map((block) => {
          if (block.name === 'add_highlight') {
            return {
              type: 'tool_result' as const,
              tool_use_id: block.id,
              content: 'Highlight added successfully.',
            };
          }

          if (block.name === 'cite_source') {
            const input = block.input as { url?: string; title?: string };
            return {
              type: 'tool_result' as const,
              tool_use_id: block.id,
              content: `Source cited: ${input.title || input.url}`,
            };
          }

          return {
            type: 'tool_result' as const,
            tool_use_id: block.id,
            content: 'Tool not available in local mode.',
            is_error: true,
          };
        });

        messages = [
          ...messages,
          { role: 'assistant', content: contentBlocks },
          { role: 'user', content: toolResults },
        ];
      } else {
        continueLoop = false;
      }
    }

    if (!clientDisconnected) {
      safeSseWrite(`event: done\ndata: ${JSON.stringify({ messageId: crypto.randomUUID() })}\n\n`);
      res.end();
    }
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      logger.info({ projectId }, 'Assistant stream aborted (timeout or client disconnect)');
    } else {
      logger.error({ error: error?.message, projectId }, 'Assistant chat stream failed');
    }
    if (!clientDisconnected) {
      safeSseWrite(`event: error\ndata: ${JSON.stringify({ error: 'Stream failed' })}\n\n`);
      res.end();
    }
  }
});

export default router;
