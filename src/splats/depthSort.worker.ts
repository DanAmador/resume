import { createDepthSorter, type SortData, type SortJob } from './depthSort';

let sort: ReturnType<typeof createDepthSorter> | null = null;

// the first message is the data, the rest are jobs; the arrays go back and forth without copying
self.onmessage = ({ data }: MessageEvent<SortData | SortJob>) => {
  if ('positions' in data) {
    sort = createDepthSorter(data);
    return;
  }
  sort!(data);
  self.postMessage(data, { transfer: [data.order.buffer, data.matrices.buffer, data.view.buffer] });
};
