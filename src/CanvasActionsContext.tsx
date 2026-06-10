import { createContext, useContext } from 'react';
import type {
  AiNodeData,
  CanvasNodeData,
  StoryboardFrame,
  StoryboardGenNodeData,
  StoryboardNodeData,
} from './types';

export interface CanvasActions {
  deleteNode: (nodeId: string) => void;
  deleteEdge: (edgeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  updateNodeData: (nodeId: string, patch: Partial<CanvasNodeData>) => void;
  uploadImage: (nodeId: string, file: File) => Promise<void>;
  generateAiImage: (nodeId: string) => Promise<void>;
  generateStoryboardImage: (nodeId: string, gridOnly?: boolean) => Promise<void>;
  splitImageNode: (nodeId: string) => Promise<void>;
  cropImageNode: (nodeId: string) => Promise<void>;
  annotateImageNode: (nodeId: string) => Promise<void>;
  downloadImageNode: (nodeId: string) => void;
  openImage: (source: string) => void;
  mergeStoryboard: (nodeId: string) => Promise<void>;
  downloadStoryboardZip: (nodeId: string) => Promise<void>;
  updateStoryboardFrame: (
    nodeId: string,
    frameId: string,
    patch: Partial<StoryboardFrame>
  ) => void;
  moveStoryboardFrame: (nodeId: string, frameId: string, direction: -1 | 1) => void;
  extractStoryboardFrame: (nodeId: string, frameId: string) => void;
  replaceStoryboardFrameFromInput: (nodeId: string, frameId: string) => Promise<void>;
  resizeStoryboardGrid: (
    nodeId: string,
    patch: Pick<StoryboardGenNodeData, 'rows' | 'cols'>
  ) => void;
  updateAiNode: (nodeId: string, patch: Partial<AiNodeData>) => void;
  updateStoryboardNode: (nodeId: string, patch: Partial<StoryboardNodeData>) => void;
}

export const CanvasActionsContext = createContext<CanvasActions | null>(null);

export function useCanvasActions(): CanvasActions {
  const actions = useContext(CanvasActionsContext);
  if (!actions) {
    throw new Error('CanvasActionsContext is missing');
  }
  return actions;
}
