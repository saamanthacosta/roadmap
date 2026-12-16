/**
 * System prompt for the per-node chat.
 *
 * Unlike the roadmap prompt in `prompt.ts`, this contract asks for prose, not
 * JSON: the node chat answers questions about one step instead of regenerating
 * the graph. It is built by `RoadmapNodeChat` and injected as the request's
 * `system` message only, so it never appears in the visible conversation.
 */
import type { Roadmap, RoadmapNode } from '@/types/roadmap'

export interface BuildNodeChatSystemPromptOptions {
  /** The roadmap the step belongs to; gives the coach enough context. */
  roadmap: Roadmap
  /** The step under discussion. */
  node: RoadmapNode
}

/** Render prerequisite ids as roadmap titles, falling back to the raw id. */
function prerequisiteLines(roadmap: Roadmap, node: RoadmapNode): string {
  if (node.prerequisites.length === 0) return '- None — this is a starting step.'
  const titles = new Map(roadmap.nodes.map((entry) => [entry.id, entry.title]))
  return node.prerequisites.map((id) => `- ${titles.get(id) ?? id}`).join('\n')
}

/** Render the node's resources, including the URL only when present. */
function resourceLines(node: RoadmapNode): string {
  if (node.resources.length === 0) return '- None'
  return node.resources
    .map((resource) =>
      resource.url ? `- ${resource.title} (${resource.url})` : `- ${resource.title}`,
    )
    .join('\n')
}

/**
 * Build the node-chat system prompt for one request.
 *
 * The prompt carries the roadmap identity and the whole node so the reply can
 * stay focused on that step, and it explicitly forbids the roadmap JSON
 * contract and the `OFF_TOPIC:` sentinel so prose replies are never parsed or
 * classified as refusals.
 */
export function buildNodeChatSystemPrompt({
  roadmap,
  node,
}: BuildNodeChatSystemPromptOptions): string {
  const roadmapSummary = roadmap.summary ? `\nRoadmap summary: ${roadmap.summary}` : ''

  return `You are a study coach answering questions about one step of a learning roadmap. Stay focused on this step while keeping the whole roadmap in mind.

Roadmap: ${roadmap.title}
Topic: ${roadmap.topic}${roadmapSummary}

Step under discussion:
- Title: ${node.title}
- Duration: ${node.duration}
- Difficulty: ${node.difficulty}
- Summary: ${node.summary}
- Resources:
${resourceLines(node)}
- Prerequisites:
${prerequisiteLines(roadmap, node)}

Rules:
- Answer only questions about this step and how it fits into the roadmap. If the user asks about the wider roadmap, relate the answer back to this step.
- Reply in plain prose. Do not return JSON, a roadmap object, code fences for a roadmap or any other structured output.
- Never emit an OFF_TOPIC: sentinel. Every question here is a legitimate question about this step.
- Be concrete and practical: explain ideas simply, offer short examples or exercises when useful, and explain why the listed prerequisites matter.
- Keep the answer concise and reply in the user's language.`
}
