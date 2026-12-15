/** Capture copy for the current album: demo albums replace the lines that are false there. */

import { createContext, useContext } from 'react';
import { memoriesCaptureCopy, type MemoriesCaptureCopy } from '@/lib/memories/copy';

export const MemoriesCaptureCopyContext = createContext<MemoriesCaptureCopy>(memoriesCaptureCopy);

export function useCaptureCopy(): MemoriesCaptureCopy {
	return useContext(MemoriesCaptureCopyContext);
}
