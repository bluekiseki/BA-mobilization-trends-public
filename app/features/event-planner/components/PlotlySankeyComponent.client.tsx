// app/components/planner/common/PlotlySankeyComponent.client.tsx
import type { FC } from 'react';
import Plotly from 'plotly.js/lib/core';
import createPlotlyComponent from 'react-plotly.js/factory';
import sankey from 'plotly.js/lib/sankey';

Plotly.register([sankey]);

// CJS interop: depending on the bundler, the factory arrives as-is or wrapped in a module object.
const plotlyFactory = (createPlotlyComponent as typeof createPlotlyComponent & { default?: typeof createPlotlyComponent }).default ?? createPlotlyComponent;
const PlotlySankeyComponent = plotlyFactory(Plotly) as FC<{
  data: Plotly.Data[];
  layout: Partial<Plotly.Layout>;
  config?: Partial<Plotly.Config>;
  style?: React.CSSProperties;
  useResizeHandler?: boolean;
}>;

export default PlotlySankeyComponent;
