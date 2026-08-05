/**
 * =============================================
 * UTM Data Analyzer — Chart Manager Module
 * =============================================
 * Manages interactive Plotly.js chart rendering for UTM test data.
 *
 * Features:
 *  - Multiple graph types (Stress-Strain, Load-Extension, Force-Time, Stress-Time)
 *  - WebGL rendering (scattergl) for datasets > 5K points
 *  - Engineering point annotations (UTS, Yield, Fracture)
 *  - Dynamic controls (color, thickness, markers, grid)
 *  - Theme-aware layout (dark/light)
 *  - Responsive resizing
 */
var UTM = UTM || {};

UTM.ChartManager = (function () {
  'use strict';

  /* ---- State ---- */
  var plotDiv = null;
  var currentState = {
    parsedData: null,
    mapping: null,
    units: null,
    results: null,
    columns: null
  };

  var settings = {
    graphType: 'stress-strain',
    showGrid: true,
    lineColor: '#3b82f6',
    lineWidth: 2,
    showMarkers: false,
    showAnnotations: true
  };

  /* ---- Graph Type Definitions ---- */
  var GRAPH_TYPES = {
    'stress-strain': {
      label: 'Stress vs Strain',
      xType: 'strain',
      yType: 'stress',
      xLabel: 'Strain',
      yLabel: 'Stress'
    },
    'load-extension': {
      label: 'Load vs Extension',
      xType: 'extension',
      yType: 'load',
      xLabel: 'Extension',
      yLabel: 'Load'
    },
    'force-time': {
      label: 'Force vs Time',
      xType: 'time',
      yType: 'load',
      xLabel: 'Time',
      yLabel: 'Force'
    },
    'stress-time': {
      label: 'Stress vs Time',
      xType: 'time',
      yType: 'stress',
      xLabel: 'Time',
      yLabel: 'Stress'
    }
  };

  /* =============================================
   * PUBLIC: init(divId)
   * Initialize the chart container
   * ============================================= */
  function init(divId) {
    plotDiv = document.getElementById(divId);
  }

  /* =============================================
   * PUBLIC: render(data, mapping, units, results, columns, graphType)
   * Render or re-render the chart
   * ============================================= */
  function render(data, mapping, units, results, columns, graphType) {
    if (!plotDiv) return;

    // Store current state for re-renders
    currentState.parsedData = data;
    currentState.mapping = mapping;
    currentState.units = units;
    currentState.results = results;
    currentState.columns = columns;

    if (graphType) settings.graphType = graphType;

    // Get the graph configuration
    var graphConfig = GRAPH_TYPES[settings.graphType];
    if (!graphConfig) {
      settings.graphType = 'stress-strain';
      graphConfig = GRAPH_TYPES['stress-strain'];
    }

    // Get aligned X and Y data
    var xCol = columns[graphConfig.xType];
    var yCol = columns[graphConfig.yType];

    if (!xCol || !yCol || xCol.length === 0 || yCol.length === 0) {
      showEmptyState('No data available for ' + graphConfig.label);
      return;
    }

    // Ensure arrays are the same length
    var len = Math.min(xCol.length, yCol.length);
    var xData = xCol.slice(0, len);
    var yData = yCol.slice(0, len);

    // Build axis labels with units
    var xUnit = units[graphConfig.xType] || '';
    var yUnit = units[graphConfig.yType] || '';
    var xAxisLabel = graphConfig.xLabel + (xUnit ? ' (' + xUnit + ')' : '');
    var yAxisLabel = graphConfig.yLabel + (yUnit ? ' (' + yUnit + ')' : '');

    // Determine if we should use WebGL for large datasets
    var useWebGL = len > 5000;

    // ---- Build main data trace ----
    var mainTrace = {
      x: xData,
      y: yData,
      type: useWebGL ? 'scattergl' : 'scatter',
      mode: settings.showMarkers ? 'lines+markers' : 'lines',
      name: graphConfig.label,
      line: {
        color: settings.lineColor,
        width: settings.lineWidth,
        shape: 'linear'
      },
      marker: {
        size: Math.max(2, 4 - Math.floor(len / 10000)),
        color: settings.lineColor,
        opacity: 0.7
      },
      hovertemplate:
        '<b>' + graphConfig.xLabel + ':</b> %{x:.4f} ' + xUnit +
        '<br><b>' + graphConfig.yLabel + ':</b> %{y:.4f} ' + yUnit +
        '<extra></extra>'
    };

    var traces = [mainTrace];

    // ---- Add engineering marker traces ----
    if (settings.showAnnotations && results) {
      var markerTraces = createMarkerTraces(results, graphConfig, xCol, yCol, units, columns);
      traces = traces.concat(markerTraces);
    }

    // ---- Build layout ----
    var layout = createLayout(xAxisLabel, yAxisLabel, graphConfig.label);

    // ---- Plotly config ----
    var config = {
      responsive: true,
      displayModeBar: true,
      modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toggleSpikelines'],
      displaylogo: false,
      toImageButtonOptions: {
        format: 'png',
        filename: 'utm_' + settings.graphType,
        height: 900,
        width: 1400,
        scale: 2
      },
      scrollZoom: true
    };

    // ---- Render ----
    Plotly.newPlot(plotDiv, traces, layout, config);

    // Handle window resize
    window.addEventListener('resize', handleResize);
  }

  /* =============================================
   * Create the Plotly layout object
   * Theme-aware (reads data-theme attribute)
   * ============================================= */
  function createLayout(xAxisLabel, yAxisLabel, title) {
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    var bgColor = isDark ? '#0b1120' : '#ffffff';
    var paperColor = isDark ? '#0b1120' : '#ffffff';
    var gridColor = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(100, 116, 139, 0.1)';
    var textColor = isDark ? '#94a3b8' : '#64748b';
    var titleColor = isDark ? '#f1f5f9' : '#0f172a';
    var lineColor = isDark ? 'rgba(148, 163, 184, 0.15)' : 'rgba(100, 116, 139, 0.18)';

    return {
      title: {
        text: title,
        font: {
          family: 'Inter, sans-serif',
          size: 16,
          color: titleColor,
          weight: 600
        },
        x: 0.5,
        xanchor: 'center',
        y: 0.98
      },
      xaxis: {
        title: {
          text: xAxisLabel,
          font: { family: 'Inter, sans-serif', size: 13, color: textColor },
          standoff: 12
        },
        tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: textColor },
        showgrid: settings.showGrid,
        gridcolor: gridColor,
        gridwidth: 1,
        zeroline: true,
        zerolinecolor: lineColor,
        zerolinewidth: 1,
        linecolor: lineColor,
        linewidth: 1,
        showline: true,
        mirror: false,
        tickformat: '.4~g',
        automargin: true
      },
      yaxis: {
        title: {
          text: yAxisLabel,
          font: { family: 'Inter, sans-serif', size: 13, color: textColor },
          standoff: 12
        },
        tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: textColor },
        showgrid: settings.showGrid,
        gridcolor: gridColor,
        gridwidth: 1,
        zeroline: true,
        zerolinecolor: lineColor,
        zerolinewidth: 1,
        linecolor: lineColor,
        linewidth: 1,
        showline: true,
        mirror: false,
        tickformat: '.4~g',
        automargin: true
      },
      plot_bgcolor: bgColor,
      paper_bgcolor: paperColor,
      margin: { l: 65, r: 30, t: 50, b: 60 },
      hovermode: 'closest',
      hoverlabel: {
        bgcolor: isDark ? '#1e293b' : '#ffffff',
        bordercolor: isDark ? '#334155' : '#e2e8f0',
        font: {
          family: 'Inter, sans-serif',
          size: 12,
          color: isDark ? '#f1f5f9' : '#0f172a'
        }
      },
      legend: {
        x: 1,
        y: 1,
        xanchor: 'right',
        yanchor: 'top',
        bgcolor: 'rgba(0,0,0,0)',
        borderwidth: 0,
        font: {
          family: 'Inter, sans-serif',
          size: 11,
          color: textColor
        },
        itemsizing: 'constant',
        tracegroupgap: 4
      },
      showlegend: true,
      dragmode: 'zoom',
      modebar: {
        bgcolor: 'rgba(0,0,0,0)',
        color: textColor,
        activecolor: isDark ? '#3b82f6' : '#2563eb',
        orientation: 'h'
      }
    };
  }

  /* =============================================
   * Create marker traces for engineering points
   * Returns array of Plotly trace objects for UTS, Yield, Fracture, etc.
   * ============================================= */
  function createMarkerTraces(results, graphConfig, xCol, yCol, units, columns) {
    var traces = [];

    // Define which results to mark on which graph types
    var markersConfig = {
      'stress-strain': [
        { key: 'uts', xSource: 'strain', ySource: 'stress', label: 'UTS' },
        { key: 'yieldPoint', xSource: 'strain', ySource: 'stress', label: 'Yield Point' },
        { key: 'fracturePoint', xSource: 'strain', ySource: 'stress', label: 'Fracture' }
      ],
      'load-extension': [
        { key: 'maxLoad', xSource: 'extension', ySource: 'load', label: 'Max Load' },
        { key: 'fracturePoint', xSource: 'extension', ySource: 'load', label: 'Fracture' }
      ],
      'force-time': [
        { key: 'maxLoad', xSource: 'time', ySource: 'load', label: 'Max Force' }
      ],
      'stress-time': [
        { key: 'maxStress', xSource: 'time', ySource: 'stress', label: 'Max Stress' }
      ]
    };

    var markers = markersConfig[settings.graphType] || [];

    markers.forEach(function (cfg) {
      var result = results[cfg.key];
      if (!result || result.index === undefined) return;

      var xSrc = columns[cfg.xSource];
      var ySrc = columns[cfg.ySource];
      if (!xSrc || !ySrc) return;

      var idx = result.index;
      if (idx < 0 || idx >= Math.min(xSrc.length, ySrc.length)) return;

      var xVal = xSrc[idx];
      var yVal;

      // For yield point, use the calculated stress value
      if (cfg.key === 'yieldPoint' && result.value !== undefined) {
        yVal = result.value;
        // Use strain value from yield calculation if available
        if (result.strain !== undefined && cfg.xSource === 'strain') {
          xVal = result.strain;
        }
      } else {
        yVal = ySrc[idx];
      }

      if (xVal === undefined || yVal === undefined) return;

      var color = result.color || '#ef4444';

      traces.push({
        x: [xVal],
        y: [yVal],
        type: 'scatter',
        mode: 'markers+text',
        name: cfg.label,
        marker: {
          size: 12,
          color: color,
          symbol: 'diamond',
          line: {
            color: 'white',
            width: 2
          }
        },
        text: [cfg.label],
        textposition: 'top center',
        textfont: {
          family: 'Inter, sans-serif',
          size: 11,
          color: color,
          weight: 600
        },
        hovertemplate:
          '<b>' + cfg.label + '</b><br>' +
          'X: %{x:.4f}<br>Y: %{y:.4f}<extra></extra>',
        showlegend: true
      });
    });

    return traces;
  }

  /* =============================================
   * Show empty state when no data is available
   * ============================================= */
  function showEmptyState(message) {
    if (!plotDiv) return;
    plotDiv.innerHTML =
      '<div class="chart-empty">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
          '<path d="M3 3v18h18"/>' +
          '<path d="M7 16l4-8 4 4 5-9"/>' +
        '</svg>' +
        '<p>' + (message || 'No data to display') + '</p>' +
        '<p style="font-size: 0.85em; opacity: 0.6;">Try selecting a different graph type</p>' +
      '</div>';
  }

  /* =============================================
   * PUBLIC: updateSetting(key, value)
   * Update a chart setting and re-render
   * ============================================= */
  function updateSetting(key, value) {
    settings[key] = value;

    if (!currentState.columns) return;

    // For grid changes, just relayout (faster)
    if (key === 'showGrid' && plotDiv && plotDiv.data) {
      Plotly.relayout(plotDiv, {
        'xaxis.showgrid': value,
        'yaxis.showgrid': value
      });
      return;
    }

    // For line color/width changes, restyle (faster than full re-render)
    if ((key === 'lineColor' || key === 'lineWidth') && plotDiv && plotDiv.data) {
      var update = {};
      if (key === 'lineColor') {
        update['line.color'] = value;
        update['marker.color'] = value;
      }
      if (key === 'lineWidth') {
        update['line.width'] = value;
      }
      Plotly.restyle(plotDiv, update, [0]); // Only update first trace (data trace)
      return;
    }

    // For markers toggle, restyle
    if (key === 'showMarkers' && plotDiv && plotDiv.data) {
      Plotly.restyle(plotDiv, {
        mode: value ? 'lines+markers' : 'lines'
      }, [0]);
      return;
    }

    // For graph type or annotations, full re-render
    render(
      currentState.parsedData,
      currentState.mapping,
      currentState.units,
      currentState.results,
      currentState.columns,
      key === 'graphType' ? value : settings.graphType
    );
  }

  /* =============================================
   * PUBLIC: resetZoom()
   * Reset the chart zoom to show all data
   * ============================================= */
  function resetZoom() {
    if (!plotDiv) return;
    Plotly.relayout(plotDiv, {
      'xaxis.autorange': true,
      'yaxis.autorange': true
    });
  }

  /* =============================================
   * PUBLIC: updateTheme()
   * Re-render chart with current theme colors
   * ============================================= */
  function updateTheme() {
    if (!currentState.columns) return;
    render(
      currentState.parsedData,
      currentState.mapping,
      currentState.units,
      currentState.results,
      currentState.columns,
      settings.graphType
    );
  }

  /* =============================================
   * PUBLIC: getAvailableGraphTypes(columns)
   * Returns which graph types have data available
   * ============================================= */
  function getAvailableGraphTypes(columns) {
    var available = [];
    for (var key in GRAPH_TYPES) {
      if (!GRAPH_TYPES.hasOwnProperty(key)) continue;
      var gt = GRAPH_TYPES[key];
      if (columns[gt.xType] && columns[gt.yType] &&
          columns[gt.xType].length > 0 && columns[gt.yType].length > 0) {
        available.push({
          key: key,
          label: gt.label
        });
      }
    }
    return available;
  }

  /* =============================================
   * PUBLIC: getDefaultGraphType(columns)
   * Returns the best default graph type for the data
   * ============================================= */
  function getDefaultGraphType(columns) {
    // Prefer Stress vs Strain if available
    if (columns.stress && columns.strain &&
        columns.stress.length > 0 && columns.strain.length > 0) {
      return 'stress-strain';
    }
    // Then Load vs Extension
    if (columns.load && columns.extension &&
        columns.load.length > 0 && columns.extension.length > 0) {
      return 'load-extension';
    }
    // Then Force vs Time
    if (columns.load && columns.time &&
        columns.load.length > 0 && columns.time.length > 0) {
      return 'force-time';
    }
    // Then Stress vs Time
    if (columns.stress && columns.time &&
        columns.stress.length > 0 && columns.time.length > 0) {
      return 'stress-time';
    }
    return 'stress-strain'; // fallback
  }

  /* =============================================
   * Handle window resize
   * ============================================= */
  function handleResize() {
    if (plotDiv && plotDiv.data) {
      Plotly.Plots.resize(plotDiv);
    }
  }

  /* =============================================
   * PUBLIC: getSettings()
   * Returns current chart settings
   * ============================================= */
  function getSettings() {
    return Object.assign({}, settings);
  }

  /* =============================================
   * PUBLIC: getPlotDiv()
   * Returns the Plotly div element
   * ============================================= */
  function getPlotDiv() {
    return plotDiv;
  }

  /* ---- Public API ---- */
  return {
    init: init,
    render: render,
    updateSetting: updateSetting,
    resetZoom: resetZoom,
    updateTheme: updateTheme,
    getAvailableGraphTypes: getAvailableGraphTypes,
    getDefaultGraphType: getDefaultGraphType,
    getSettings: getSettings,
    getPlotDiv: getPlotDiv,
    GRAPH_TYPES: GRAPH_TYPES
  };
})();
