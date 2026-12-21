//PlotlyComponent.tsx

import type { FC } from 'react';
import Plotly from 'plotly.js/lib/core';
// import Plotly from 'plotly.js'
import createPlotlyComponent from 'react-plotly.js/factory';
import heatmap from 'plotly.js/lib/heatmap';
import bar from 'plotly.js/lib/bar';
import scatter from 'plotly.js/lib/scatter';

Plotly.register([heatmap, bar, scatter]);

// CJS interop: depending on the bundler, the factory arrives as-is or wrapped in a module object.
const plotlyFactory = (createPlotlyComponent as typeof createPlotlyComponent & { default?: typeof createPlotlyComponent }).default ?? createPlotlyComponent;
const PlotlyComponent = plotlyFactory(Plotly) as FC<{
  data: Plotly.Data[];
  layout: Partial<Plotly.Layout>;
  config?: Partial<Plotly.Config>;
  style?: React.CSSProperties;
  useResizeHandler?: boolean;
  onHover?: (event: Readonly<Plotly.PlotHoverEvent>) => void;
  onClick?: (event: Readonly<Plotly.PlotMouseEvent>) => void;
  onUnhover?: (event: Readonly<Plotly.PlotMouseEvent>) => void;
}>;

export default PlotlyComponent;
