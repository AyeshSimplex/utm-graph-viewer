/**
 * =============================================
 * UTM Data Analyzer — Main Application Module
 * =============================================
 * Orchestrates the entire application:
 *  - Theme management (dark/light)
 *  - File upload (drag-and-drop + browse)
 *  - Data processing pipeline
 *  - UI updates (dashboard, tables, results)
 *  - Graph control wiring
 *  - Export button wiring
 *
 * Pipeline: File → FileParser → ColumnMapper → DataProcessor → ChartManager
 */
var UTM = UTM || {};

UTM.App = (function () {
  'use strict';

  /* ---- Application State ---- */
  var state = {
    fileInfo: null,     // Parsed file metadata
    headers: null,      // Column headers
    data: null,         // Raw numeric data array
    mapping: null,      // { type: columnIndex }
    units: null,        // { type: unitString }
    columns: null,      // { type: dataArray }
    results: null       // Engineering results
  };

  /* =============================================
   * PUBLIC: init()
   * Initialize the entire application
   * ============================================= */
  function init() {
    initTheme();
    initDropZone();
    initChartControls();
    initExportButtons();
    UTM.ChartManager.init('plotlyChart');

    console.log('%c UTM Data Analyzer Ready ', 'background: #3b82f6; color: white; padding: 4px 8px; border-radius: 4px; font-weight: bold;');
  }

  /* =============================================
   * THEME MANAGEMENT
   * Persists user preference in localStorage
   * ============================================= */
  function initTheme() {
    var toggle = document.getElementById('themeToggle');
    if (!toggle) return;

    // Load saved theme or default to dark
    var saved = localStorage.getItem('utm-theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    updateThemeIcon(saved);

    toggle.addEventListener('click', function () {
      var current = document.documentElement.getAttribute('data-theme');
      var next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('utm-theme', next);
      updateThemeIcon(next);

      // Re-render chart with new theme colors
      if (state.columns) {
        UTM.ChartManager.updateTheme();
      }
    });
  }

  function updateThemeIcon(theme) {
    var sunIcon = document.getElementById('sunIcon');
    var moonIcon = document.getElementById('moonIcon');
    if (sunIcon) sunIcon.style.opacity = theme === 'dark' ? '0.3' : '1';
    if (moonIcon) moonIcon.style.opacity = theme === 'dark' ? '1' : '0.3';
  }

  /* =============================================
   * FILE UPLOAD (Drag & Drop + Browse)
   * ============================================= */
  function initDropZone() {
    var dropZone = document.getElementById('dropZone');
    var fileInput = document.getElementById('fileInput');
    if (!dropZone || !fileInput) return;

    // Drag events
    ['dragenter', 'dragover'].forEach(function (evt) {
      dropZone.addEventListener(evt, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('drag-active');
      });
    });

    ['dragleave', 'drop'].forEach(function (evt) {
      dropZone.addEventListener(evt, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.remove('drag-active');
      });
    });

    // Handle file drop
    dropZone.addEventListener('drop', function (e) {
      var files = e.dataTransfer.files;
      if (files.length > 0) {
        handleFile(files[0]);
      }
    });

    // Handle file browse
    fileInput.addEventListener('change', function () {
      if (fileInput.files.length > 0) {
        handleFile(fileInput.files[0]);
      }
    });

    // Click on drop zone triggers file input
    dropZone.addEventListener('click', function (e) {
      // Don't trigger if clicking on the file input itself
      if (e.target !== fileInput) {
        fileInput.click();
      }
    });
  }

  /* =============================================
   * MAIN PROCESSING PIPELINE
   * File → Parse → Map Columns → Process → Chart
   * ============================================= */
  function handleFile(file) {
    // Validate file type
    var ext = file.name.split('.').pop().toLowerCase();
    var validExts = ['txt', 'csv', 'dat', 'tsv', 'asc', 'raw'];
    if (validExts.indexOf(ext) === -1) {
      showToast('Unsupported file format. Please use TXT, CSV, or DAT files.', 'error');
      return;
    }

    // Show loading overlay
    showLoading(true);
    updateLoadingText('Reading file…', '');

    // Mark drop zone as loaded
    var dropZone = document.getElementById('dropZone');
    if (dropZone) {
      dropZone.classList.add('file-loaded');
    }

    // Parse the file
    UTM.FileParser.parse(file, function (pct, msg) {
      updateLoadingProgress(pct, msg);
    })
    .then(function (parsed) {
      state.fileInfo = parsed;
      state.headers = parsed.headers;
      state.data = parsed.data;

      // Auto-detect column mappings
      var detection = UTM.ColumnMapper.autoDetect(parsed.headers);
      state.mapping = detection.mapping;
      state.units = detection.units;

      // Extract column data
      extractColumns();

      // Run engineering calculations
      runAnalysis();

      // Update the UI
      updateFileInfoPanel(parsed);
      updateColumnMappingUI(parsed.headers, state.mapping, state.units);
      updateDataPreviewTable(parsed.headers, parsed.data);
      updateResultsPanel(state.results);

      // Determine best graph type and render
      var graphType = UTM.ChartManager.getDefaultGraphType(state.columns);
      populateGraphTypeSelector(state.columns);
      setGraphTypeSelector(graphType);

      UTM.ChartManager.render(
        state.data, state.mapping, state.units,
        state.results, state.columns, graphType
      );

      // Show dashboard
      showDashboard(true);
      showLoading(false);
      showToast('File loaded: ' + parsed.totalRows.toLocaleString() + ' data points', 'success');
    })
    .catch(function (err) {
      showLoading(false);
      showToast('Error: ' + err.message, 'error');
      console.error('Parsing error:', err);
    });
  }

  /* =============================================
   * Extract column arrays from raw data using mapping
   * ============================================= */
  function extractColumns() {
    state.columns = {};
    var types = ['time', 'load', 'extension', 'stress', 'strain'];

    types.forEach(function (type) {
      if (state.mapping[type] !== undefined) {
        state.columns[type] = UTM.ColumnMapper.extractColumn(state.data, state.mapping[type]);
      } else {
        state.columns[type] = null;
      }
    });
  }

  /* =============================================
   * Run engineering analysis
   * ============================================= */
  function runAnalysis() {
    state.results = UTM.DataProcessor.analyze(state.columns, state.units);
  }

  /* =============================================
   * UI UPDATE: File Info Panel
   * ============================================= */
  function updateFileInfoPanel(parsed) {
    setTextContent('infoFileName', parsed.fileName);
    setTextContent('infoFileSize', formatFileSize(parsed.fileSize));
    setTextContent('infoFileType', parsed.fileType);
    setTextContent('infoDelimiter', parsed.delimiter);
    setTextContent('infoRows', parsed.totalRows.toLocaleString());
    setTextContent('infoColumns', parsed.totalColumns.toString());

    // Metadata panel
    var metaList = document.getElementById('metadataList');
    if (metaList) {
      var metaKeys = Object.keys(parsed.metadata);
      if (metaKeys.length === 0) {
        metaList.innerHTML = '<p style="color: var(--text-muted); font-size: var(--text-sm);">No metadata detected</p>';
      } else {
        var html = '';
        // Show max 15 metadata items
        var showCount = Math.min(metaKeys.length, 15);
        for (var i = 0; i < showCount; i++) {
          html += '<div class="metadata-item">' +
            '<span class="metadata-key">' + escapeHtml(metaKeys[i]) + '</span>' +
            '<span class="metadata-val">' + escapeHtml(parsed.metadata[metaKeys[i]]) + '</span>' +
          '</div>';
        }
        if (metaKeys.length > 15) {
          html += '<div class="metadata-item"><span class="metadata-key" style="color: var(--text-muted);">…and ' + (metaKeys.length - 15) + ' more</span></div>';
        }
        metaList.innerHTML = html;
      }
    }
  }

  /* =============================================
   * UI UPDATE: Column Mapping
   * ============================================= */
  function updateColumnMappingUI(headers, mapping, units) {
    var container = document.getElementById('columnMappingGrid');
    if (!container) return;

    var columnTypes = UTM.ColumnMapper.getColumnTypes();
    var html = '';

    columnTypes.forEach(function (ct) {
      var currentIdx = mapping[ct.key];
      var isMapped = currentIdx !== undefined && currentIdx !== null;
      var currentUnit = units[ct.key] || ct.defaultUnit;

      html += '<div class="mapping-item">';
      html += '  <label class="mapping-label">' + ct.icon + ' ' + ct.label + '</label>';
      html += '  <select class="mapping-select" data-column-type="' + ct.key + '">';
      html += '    <option value="-1"' + (!isMapped ? ' selected' : '') + '>— Not mapped —</option>';

      for (var h = 0; h < headers.length; h++) {
        var selected = (isMapped && currentIdx === h) ? ' selected' : '';
        html += '    <option value="' + h + '"' + selected + '>' + escapeHtml(headers[h]) + '</option>';
      }

      html += '  </select>';
      html += '  <span class="mapping-status' + (isMapped ? '' : ' unmapped') + '">';
      html += isMapped ? '✓ Detected (' + currentUnit + ')' : 'Not detected';
      html += '  </span>';
      html += '</div>';
    });

    container.innerHTML = html;

    // Wire up change events for manual re-mapping
    var selects = container.querySelectorAll('.mapping-select');
    selects.forEach(function (select) {
      select.addEventListener('change', function () {
        var type = this.getAttribute('data-column-type');
        var value = parseInt(this.value, 10);

        if (value >= 0) {
          state.mapping[type] = value;
          // Re-detect unit from the new header
          var header = state.headers[value];
          var detected = detectUnitFromHeader(header, type);
          state.units[type] = detected;
        } else {
          delete state.mapping[type];
          delete state.units[type];
        }

        // Update status text
        var statusEl = this.parentElement.querySelector('.mapping-status');
        if (statusEl) {
          if (value >= 0) {
            statusEl.textContent = '✓ Mapped (' + (state.units[type] || '') + ')';
            statusEl.classList.remove('unmapped');
          } else {
            statusEl.textContent = 'Not mapped';
            statusEl.classList.add('unmapped');
          }
        }

        // Re-process and re-render
        extractColumns();
        runAnalysis();
        updateResultsPanel(state.results);
        populateGraphTypeSelector(state.columns);

        var graphType = UTM.ChartManager.getDefaultGraphType(state.columns);
        UTM.ChartManager.render(
          state.data, state.mapping, state.units,
          state.results, state.columns, graphType
        );
      });
    });
  }

  /* Simple unit detection for manual re-mapping */
  function detectUnitFromHeader(header, type) {
    var unitPatterns = {
      load: { 'kN': /kn/i, 'N': /\bn\b/i, 'lbf': /lbf/i },
      extension: { 'mm': /mm/i, 'cm': /cm/i, 'in': /\bin/i },
      stress: { 'GPa': /gpa/i, 'MPa': /mpa/i, 'psi': /psi/i },
      strain: { 'mm/mm': /mm\/mm/i, '%': /%/i },
      time: { 'min': /min/i, 's': /\bs\b|sec/i }
    };

    var patterns = unitPatterns[type] || {};
    for (var unit in patterns) {
      if (patterns[unit].test(header)) return unit;
    }

    // Default units
    var defaults = { load: 'N', extension: 'mm', stress: 'MPa', strain: '%', time: 's' };
    return defaults[type] || '';
  }

  /* =============================================
   * UI UPDATE: Data Preview Table
   * Shows first 100 rows of data
   * ============================================= */
  function updateDataPreviewTable(headers, data) {
    var wrapper = document.getElementById('dataTableWrapper');
    if (!wrapper) return;

    var previewCount = Math.min(data.length, 100);

    // Build table HTML
    var html = '<table class="data-table">';

    // Header
    html += '<thead><tr>';
    html += '<th>#</th>';
    headers.forEach(function (h) {
      html += '<th>' + escapeHtml(h) + '</th>';
    });
    html += '</tr></thead>';

    // Body
    html += '<tbody>';
    for (var r = 0; r < previewCount; r++) {
      html += '<tr>';
      html += '<td style="color: var(--text-muted);">' + (r + 1) + '</td>';
      for (var c = 0; c < data[r].length; c++) {
        var val = data[r][c];
        html += '<td>' + (val !== null ? formatNumber(val) : '—') + '</td>';
      }
      html += '</tr>';
    }
    html += '</tbody>';
    html += '</table>';

    // Row count footer
    html += '<div class="table-row-count">Showing ' + previewCount + ' of ' + data.length.toLocaleString() + ' rows</div>';

    wrapper.innerHTML = html;
  }

  /* =============================================
   * UI UPDATE: Engineering Results Panel
   * ============================================= */
  function updateResultsPanel(results) {
    var container = document.getElementById('resultsGrid');
    if (!container || !results) return;

    // Define display order
    var displayOrder = [
      'uts', 'yieldPoint', 'youngsModulus', 'maxLoad',
      'maxStress', 'maxStrain', 'fracturePoint',
      'totalElongation', 'elongationAtBreak'
    ];

    var html = '';

    displayOrder.forEach(function (key) {
      var r = results[key];
      if (!r) return;

      var highlightClass = r.highlightClass || 'highlight';
      var displayValue = formatResultValue(r.value);
      var unit = r.unit || '';

      // For yield point, show both stress and strain
      if (key === 'yieldPoint' && r.strain !== undefined) {
        displayValue += ' @ ' + formatResultValue(r.strain) + ' ' + (r.strainUnit || '%');
      }

      html += '<div class="result-item ' + highlightClass + '">';
      html += '  <span class="result-label">' + r.label + '</span>';
      html += '  <span class="result-value">' + displayValue;
      html += '    <span class="result-unit">' + unit + '</span>';
      html += '  </span>';
      html += '</div>';
    });

    if (html === '') {
      html = '<p style="color: var(--text-muted); text-align: center; padding: var(--space-4);">Insufficient data for engineering calculations. Ensure Stress and Strain columns are mapped.</p>';
    }

    container.innerHTML = html;
  }

  /* =============================================
   * CHART CONTROLS
   * ============================================= */
  function initChartControls() {
    // Graph type selector
    var graphTypeSelect = document.getElementById('graphTypeSelect');
    if (graphTypeSelect) {
      graphTypeSelect.addEventListener('change', function () {
        UTM.ChartManager.updateSetting('graphType', this.value);
      });
    }

    // Grid toggle
    var gridToggle = document.getElementById('gridToggle');
    if (gridToggle) {
      gridToggle.addEventListener('click', function () {
        this.classList.toggle('active');
        UTM.ChartManager.updateSetting('showGrid', this.classList.contains('active'));
      });
    }

    // Markers toggle
    var markersToggle = document.getElementById('markersToggle');
    if (markersToggle) {
      markersToggle.addEventListener('click', function () {
        this.classList.toggle('active');
        UTM.ChartManager.updateSetting('showMarkers', this.classList.contains('active'));
      });
    }

    // Annotations toggle
    var annotationsToggle = document.getElementById('annotationsToggle');
    if (annotationsToggle) {
      annotationsToggle.addEventListener('click', function () {
        this.classList.toggle('active');
        UTM.ChartManager.updateSetting('showAnnotations', this.classList.contains('active'));
      });
    }

    // Line color
    var lineColor = document.getElementById('lineColorPicker');
    if (lineColor) {
      lineColor.addEventListener('input', function () {
        UTM.ChartManager.updateSetting('lineColor', this.value);
      });
    }

    // Line width
    var lineWidth = document.getElementById('lineWidthRange');
    if (lineWidth) {
      lineWidth.addEventListener('input', function () {
        UTM.ChartManager.updateSetting('lineWidth', parseFloat(this.value));
      });
    }

    // Reset zoom
    var resetZoom = document.getElementById('resetZoomBtn');
    if (resetZoom) {
      resetZoom.addEventListener('click', function () {
        UTM.ChartManager.resetZoom();
      });
    }
  }

  /* Populate graph type dropdown with available types */
  function populateGraphTypeSelector(columns) {
    var select = document.getElementById('graphTypeSelect');
    if (!select) return;

    var available = UTM.ChartManager.getAvailableGraphTypes(columns);
    select.innerHTML = '';

    available.forEach(function (gt) {
      var option = document.createElement('option');
      option.value = gt.key;
      option.textContent = gt.label;
      select.appendChild(option);
    });
  }

  function setGraphTypeSelector(graphType) {
    var select = document.getElementById('graphTypeSelect');
    if (select) select.value = graphType;
  }

  /* =============================================
   * EXPORT BUTTONS
   * ============================================= */
  function initExportButtons() {
    bindClick('exportPNG', function () { UTM.ExportManager.exportPNG(); });
    bindClick('exportJPG', function () { UTM.ExportManager.exportJPG(); });
    bindClick('exportSVG', function () { UTM.ExportManager.exportSVG(); });
    bindClick('exportPDF', function () { UTM.ExportManager.exportPDF(state.results); });
    bindClick('exportCSV', function () {
      UTM.ExportManager.exportCSV(state.headers, state.data, state.mapping, state.units);
    });
  }

  /* =============================================
   * LOADING OVERLAY
   * ============================================= */
  function showLoading(visible) {
    var overlay = document.getElementById('loadingOverlay');
    if (overlay) {
      if (visible) {
        overlay.classList.add('visible');
      } else {
        overlay.classList.remove('visible');
      }
    }
  }

  function updateLoadingProgress(pct, msg) {
    var bar = document.getElementById('loadingProgressBar');
    var text = document.getElementById('loadingText');
    var subtext = document.getElementById('loadingSubtext');

    if (bar) bar.style.width = Math.min(pct, 100) + '%';
    if (text && msg) text.textContent = msg;
    if (subtext) subtext.textContent = Math.round(pct) + '%';
  }

  function updateLoadingText(msg, sub) {
    var text = document.getElementById('loadingText');
    var subtext = document.getElementById('loadingSubtext');
    if (text) text.textContent = msg;
    if (subtext) subtext.textContent = sub;
  }

  /* =============================================
   * DASHBOARD VISIBILITY
   * ============================================= */
  function showDashboard(visible) {
    var dashboard = document.getElementById('dashboard');
    if (dashboard) {
      if (visible) {
        dashboard.classList.add('visible');
      } else {
        dashboard.classList.remove('visible');
      }
    }
  }

  /* =============================================
   * TOAST NOTIFICATIONS
   * ============================================= */
  function showToast(message, type) {
    var container = document.getElementById('toastContainer');
    if (!container) {
      console.log('[Toast ' + type + '] ' + message);
      return;
    }

    var icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.innerHTML =
      '<span style="font-weight: 700;">' + (icons[type] || 'ℹ') + '</span>' +
      '<span>' + escapeHtml(message) + '</span>';

    container.appendChild(toast);

    // Auto-remove after 4 seconds
    setTimeout(function () {
      toast.style.animation = 'fadeOut 0.3s ease forwards';
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 350);
    }, 4000);
  }

  /* =============================================
   * UTILITY FUNCTIONS
   * ============================================= */

  function setTextContent(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text || '—';
  }

  function bindClick(id, handler) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('click', handler);
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(2) + ' MB';
  }

  function formatNumber(num) {
    if (Number.isInteger(num)) return num.toString();
    if (Math.abs(num) >= 100) return num.toFixed(2);
    if (Math.abs(num) >= 1) return num.toFixed(4);
    return num.toPrecision(4);
  }

  function formatResultValue(val) {
    if (val === null || val === undefined) return '—';
    if (typeof val !== 'number') return String(val);
    if (Math.abs(val) >= 10000) return val.toFixed(1);
    if (Math.abs(val) >= 100) return val.toFixed(2);
    if (Math.abs(val) >= 1) return val.toFixed(4);
    if (Math.abs(val) >= 0.001) return val.toFixed(6);
    return val.toExponential(3);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---- Public API ---- */
  return {
    init: init,
    showToast: showToast
  };
})();

/* =============================================
 * Boot the application when DOM is ready
 * ============================================= */
document.addEventListener('DOMContentLoaded', function () {
  UTM.App.init();
});
