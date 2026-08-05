/**
 * =============================================
 * UTM Data Analyzer — Export Manager Module
 * =============================================
 * Handles exporting charts and data in multiple formats:
 *  - PNG (high-resolution)
 *  - JPG (high-resolution)
 *  - SVG (vector)
 *  - PDF (with chart + results table)
 *  - CSV (processed data)
 *
 * All exports run entirely in the browser — no backend required.
 */
var UTM = UTM || {};

UTM.ExportManager = (function () {
  'use strict';

  /* =============================================
   * PUBLIC: exportPNG()
   * Export the chart as a high-resolution PNG image
   * ============================================= */
  function exportPNG() {
    var plotDiv = UTM.ChartManager.getPlotDiv();
    if (!plotDiv || !plotDiv.data) {
      showToast('No chart to export', 'error');
      return;
    }

    Plotly.downloadImage(plotDiv, {
      format: 'png',
      width: 1600,
      height: 1000,
      scale: 2,
      filename: generateFilename('chart', 'png')
    }).then(function () {
      showToast('PNG exported successfully', 'success');
    }).catch(function () {
      showToast('Failed to export PNG', 'error');
    });
  }

  /* =============================================
   * PUBLIC: exportJPG()
   * Export the chart as a JPEG image
   * ============================================= */
  function exportJPG() {
    var plotDiv = UTM.ChartManager.getPlotDiv();
    if (!plotDiv || !plotDiv.data) {
      showToast('No chart to export', 'error');
      return;
    }

    Plotly.downloadImage(plotDiv, {
      format: 'jpeg',
      width: 1600,
      height: 1000,
      scale: 2,
      filename: generateFilename('chart', 'jpg')
    }).then(function () {
      showToast('JPG exported successfully', 'success');
    }).catch(function () {
      showToast('Failed to export JPG', 'error');
    });
  }

  /* =============================================
   * PUBLIC: exportSVG()
   * Export the chart as a scalable vector graphic
   * ============================================= */
  function exportSVG() {
    var plotDiv = UTM.ChartManager.getPlotDiv();
    if (!plotDiv || !plotDiv.data) {
      showToast('No chart to export', 'error');
      return;
    }

    Plotly.downloadImage(plotDiv, {
      format: 'svg',
      width: 1600,
      height: 1000,
      filename: generateFilename('chart', 'svg')
    }).then(function () {
      showToast('SVG exported successfully', 'success');
    }).catch(function () {
      showToast('Failed to export SVG', 'error');
    });
  }

  /* =============================================
   * PUBLIC: exportPDF(results)
   * Export a PDF containing the chart image and results table
   * Uses jsPDF library
   * ============================================= */
  function exportPDF(results) {
    var plotDiv = UTM.ChartManager.getPlotDiv();
    if (!plotDiv || !plotDiv.data) {
      showToast('No chart to export', 'error');
      return;
    }

    // Check if jsPDF is available
    if (typeof window.jspdf === 'undefined') {
      showToast('PDF library not loaded', 'error');
      return;
    }

    showToast('Generating PDF…', 'info');

    // Capture the chart as a PNG data URL
    Plotly.toImage(plotDiv, {
      format: 'png',
      width: 1400,
      height: 800,
      scale: 2
    }).then(function (imgData) {
      try {
        var jsPDF = window.jspdf.jsPDF;
        var doc = new jsPDF('landscape', 'mm', 'a4');

        var pageWidth = doc.internal.pageSize.getWidth();
        var pageHeight = doc.internal.pageSize.getHeight();
        var margin = 15;

        // ---- Title ----
        doc.setFontSize(18);
        doc.setFont('helvetica', 'bold');
        doc.text('UTM Test Report', margin, margin + 5);

        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(120);
        doc.text('Generated: ' + new Date().toLocaleString(), margin, margin + 12);
        doc.text('UTM Data Analyzer', pageWidth - margin, margin + 5, { align: 'right' });
        doc.setTextColor(0);

        // ---- Divider line ----
        doc.setDrawColor(200);
        doc.setLineWidth(0.5);
        doc.line(margin, margin + 16, pageWidth - margin, margin + 16);

        // ---- Chart Image ----
        var chartY = margin + 20;
        var chartWidth = pageWidth - 2 * margin;
        var chartHeight = chartWidth * (800 / 1400); // Maintain aspect ratio

        if (chartHeight > pageHeight - chartY - 60) {
          chartHeight = pageHeight - chartY - 60;
          chartWidth = chartHeight * (1400 / 800);
        }

        var chartX = (pageWidth - chartWidth) / 2;
        doc.addImage(imgData, 'PNG', chartX, chartY, chartWidth, chartHeight);

        // ---- Results Table ----
        if (results && Object.keys(results).length > 0) {
          var tableY = chartY + chartHeight + 8;

          // Check if we need a new page
          if (tableY + 40 > pageHeight) {
            doc.addPage();
            tableY = margin;
          }

          doc.setFontSize(12);
          doc.setFont('helvetica', 'bold');
          doc.text('Engineering Results', margin, tableY + 5);
          tableY += 10;

          doc.setFontSize(9);
          doc.setFont('helvetica', 'normal');

          // Table header
          doc.setFillColor(240, 244, 248);
          doc.rect(margin, tableY, pageWidth - 2 * margin, 7, 'F');
          doc.setFont('helvetica', 'bold');
          doc.text('Property', margin + 3, tableY + 5);
          doc.text('Value', margin + 100, tableY + 5);
          doc.text('Unit', margin + 160, tableY + 5);
          tableY += 7;

          doc.setFont('helvetica', 'normal');

          // Table rows
          var resultKeys = Object.keys(results);
          for (var i = 0; i < resultKeys.length; i++) {
            var r = results[resultKeys[i]];
            if (!r || !r.label) continue;

            if (tableY + 7 > pageHeight - margin) {
              doc.addPage();
              tableY = margin;
            }

            // Alternate row coloring
            if (i % 2 === 0) {
              doc.setFillColor(248, 250, 252);
              doc.rect(margin, tableY, pageWidth - 2 * margin, 7, 'F');
            }

            doc.text(r.label || '', margin + 3, tableY + 5);
            doc.text(formatValue(r.value), margin + 100, tableY + 5);
            doc.text(r.unit || '', margin + 160, tableY + 5);
            tableY += 7;
          }

          // Table border
          doc.setDrawColor(200);
          doc.setLineWidth(0.3);
          var tableHeight = tableY - (chartY + chartHeight + 18);
          doc.rect(margin, chartY + chartHeight + 18, pageWidth - 2 * margin, tableHeight);
        }

        // ---- Footer ----
        doc.setFontSize(7);
        doc.setTextColor(150);
        doc.text(
          'UTM Data Analyzer — Engineering Report',
          pageWidth / 2,
          pageHeight - 5,
          { align: 'center' }
        );

        // Save
        doc.save(generateFilename('report', 'pdf'));
        showToast('PDF exported successfully', 'success');
      } catch (err) {
        console.error('PDF export error:', err);
        showToast('Failed to generate PDF: ' + err.message, 'error');
      }
    }).catch(function (err) {
      console.error('Chart image capture error:', err);
      showToast('Failed to capture chart for PDF', 'error');
    });
  }

  /* =============================================
   * PUBLIC: exportCSV(headers, data, mapping, units)
   * Export processed data as a CSV file
   * ============================================= */
  function exportCSV(headers, data, mapping, units) {
    if (!headers || !data || data.length === 0) {
      showToast('No data to export', 'error');
      return;
    }

    try {
      // Build CSV header row with units
      var csvHeaders = headers.map(function (h, i) {
        // Find if this column has a mapping
        for (var type in mapping) {
          if (mapping.hasOwnProperty(type) && mapping[type] === i && units[type]) {
            return '"' + h + ' (' + units[type] + ')"';
          }
        }
        return '"' + h + '"';
      });

      var csvLines = [csvHeaders.join(',')];

      // Data rows
      for (var r = 0; r < data.length; r++) {
        var row = data[r].map(function (val) {
          return val !== null && val !== undefined ? val.toString() : '';
        });
        csvLines.push(row.join(','));
      }

      var csvContent = csvLines.join('\n');
      downloadBlob(csvContent, generateFilename('data', 'csv'), 'text/csv;charset=utf-8;');
      showToast('CSV exported successfully (' + data.length + ' rows)', 'success');
    } catch (err) {
      console.error('CSV export error:', err);
      showToast('Failed to export CSV', 'error');
    }
  }

  /* =============================================
   * Helper: Download a blob
   * Creates a temporary link and triggers download
   * ============================================= */
  function downloadBlob(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    // Cleanup
    setTimeout(function () {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 100);
  }

  /* =============================================
   * Helper: Generate a descriptive filename
   * ============================================= */
  function generateFilename(prefix, ext) {
    var now = new Date();
    var datePart = now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') + '_' +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0');
    return 'UTM_' + prefix + '_' + datePart + '.' + ext;
  }

  /* =============================================
   * Helper: Format a numeric value for display
   * ============================================= */
  function formatValue(val) {
    if (val === null || val === undefined) return '—';
    if (typeof val !== 'number') return String(val);
    if (Math.abs(val) >= 1000) return val.toFixed(2);
    if (Math.abs(val) >= 1) return val.toFixed(4);
    if (Math.abs(val) >= 0.001) return val.toFixed(6);
    return val.toExponential(4);
  }

  /* =============================================
   * Helper: Show a toast notification
   * Uses the global toast system if available
   * ============================================= */
  function showToast(message, type) {
    // Use the app's toast system if available
    if (UTM.App && typeof UTM.App.showToast === 'function') {
      UTM.App.showToast(message, type);
      return;
    }

    // Fallback: use the toast container directly
    var container = document.getElementById('toastContainer');
    if (!container) return;

    var toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.innerHTML =
      '<span>' + getToastIcon(type) + '</span>' +
      '<span>' + message + '</span>';

    container.appendChild(toast);

    setTimeout(function () {
      toast.style.animation = 'fadeOut 0.3s ease forwards';
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 3000);
  }

  function getToastIcon(type) {
    switch (type) {
      case 'success': return '✓';
      case 'error':   return '✕';
      case 'info':    return 'ℹ';
      default:        return 'ℹ';
    }
  }

  /* ---- Public API ---- */
  return {
    exportPNG: exportPNG,
    exportJPG: exportJPG,
    exportSVG: exportSVG,
    exportPDF: exportPDF,
    exportCSV: exportCSV
  };
})();
