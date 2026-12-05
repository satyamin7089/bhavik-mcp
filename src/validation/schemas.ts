import { z } from 'zod';
export const id = z.number().int().positive().safe();
export const page = z.number().int().min(1).max(10000).default(1);
export const perPage = z.number().int().min(1).max(50).default(20);
export const articleFields = {
  title: z.string().trim().min(1).max(255).optional(),
  content: z.string().max(100000).optional().describe('WordPress editor HTML; not the theme’s structured sections.'),
  excerpt: z.string().max(5000).optional(),
  featured_media: z.number().int().min(0).safe().optional().describe('Existing WordPress media ID; 0 removes it.'),
  knowledge_hub: z.array(id).max(50).optional().describe('Knowledge Hub term IDs.'),
  knowledge_material: z.array(id).max(50).optional().describe('Material term IDs.'),
  knowledge_topic: z.array(id).max(50).optional().describe('Topic/category term IDs.'),
  status: z.enum(['draft', 'pending', 'private', 'publish']).optional(),
};
