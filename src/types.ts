import type { Edge, Node, Viewport } from '@xyflow/react';

export type CanvasNodeType =
  | 'upload'
  | 'ai'
  | 'export'
  | 'note'
  | 'scriptSplit'
  | 'storyboardGen'
  | 'storyboard'
  | 'group';

export interface StoryboardFrame {
  id: string;
  imageUrl: string;
  note: string;
}

export interface UploadNodeData {
  kind: 'upload';
  title: string;
  imageUrl?: string;
  fileName?: string;
  aspectRatio?: string;
}

export interface AiNodeData {
  kind: 'ai';
  title: string;
  prompt: string;
  model: 'nano-banana-2' | 'nano-banana-pro' | 'gpt-image-2';
  size: '1024x1024' | '1024x1536' | '1536x1024';
  aspectRatio: 'auto' | '1:1' | '2:3' | '3:2' | '16:9' | '9:16';
  webSearch: boolean;
  generating?: boolean;
}

export interface ExportNodeData {
  kind: 'export';
  title: string;
  imageUrl?: string;
  prompt?: string;
  status?: 'idle' | 'generating' | 'done' | 'error';
  error?: string;
  storyboardMeta?: {
    rows: number;
    cols: number;
    notes: string[];
  };
}

export interface NoteNodeData {
  kind: 'note';
  title: string;
  text: string;
  tone: 'yellow' | 'blue' | 'green' | 'rose';
}

export interface ScriptSplitNodeData {
  kind: 'scriptSplit';
  title: string;
  template: 'breakdown' | 'quickRead' | 'dialogue' | 'custom';
  prompt: string;
  scriptText: string;
  fileName?: string;
  customTemplateName?: string;
  status?: 'idle' | 'ready' | 'done';
  resultNote?: string;
}

export interface StoryboardGenNodeData {
  kind: 'storyboardGen';
  title: string;
  rows: number;
  cols: number;
  prompts: string[];
  keepStyle: boolean;
  noText: boolean;
  autoFill: boolean;
  cellRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  generating?: boolean;
}

export interface StoryboardNodeData {
  kind: 'storyboard';
  title: string;
  rows: number;
  cols: number;
  frames: StoryboardFrame[];
  showIndex: boolean;
  showNotes: boolean;
}

export interface GroupNodeData {
  kind: 'group';
  title: string;
  color: string;
}

export type CanvasNodeData = (
  | UploadNodeData
  | AiNodeData
  | ExportNodeData
  | NoteNodeData
  | ScriptSplitNodeData
  | StoryboardGenNodeData
  | StoryboardNodeData
  | GroupNodeData
) & Record<string, unknown>;

export type CanvasNode = Node<CanvasNodeData, CanvasNodeType>;
export type CanvasEdge = Edge;

export interface CanvasProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: Viewport;
}

export interface ApiSettings {
  mode: 'local' | 'gpt-compatible';
  nanoBananaBaseUrl: string;
  nanoBananaApiKey: string;
  gptImageBaseUrl: string;
  gptImageApiKey: string;
  gptImageModel: string;
}

export interface Snapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}
