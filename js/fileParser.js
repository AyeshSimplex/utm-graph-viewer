/**
 * =============================================
 * UTM Data Analyzer — File Parser Module
 * =============================================
 * Handles parsing of TXT/CSV/DAT files exported from various UTM manufacturers.
 * Supports: Instron, Shimadzu, MTS, Zwick/Roell, Tinius Olsen, etc.
 *
 * Features:
 *  - Auto-detect delimiters (tab, comma, semicolon, pipe, space)
 *  - Auto-detect where numerical data begins (skip metadata/headers)
 *  - Handle European comma-decimal format
 *  - Async chunked parsing for 100K+ row files
 *  - Extract machine metadata from header section
 */
var UTM = UTM || {};

UTM.FileParser = (function () {
  'use strict';

  /* ---- Constants ---- */
  var DELIMITERS = ['\t', ',', ';', '|'];
  var NUMBER_RE = /^-?\d*[.,]?\d+([eE][+-]?\d+)?$/;

  /* =============================================
   * PUBLIC: parse(file, onProgress) → Promise
   * ============================================= */
  function parse(file, onProgress) {
    return new Promise(function (resolve, reject) {
      progress(onProgress, 0, 'Reading file…');

      readFileAsText(file)
        .then(function (text) {
          progress(onProgress, 15, 'Detecting format…');

          var lines = text.split(/\r?\n/);
          // Remove completely empty trailing lines
          while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
            lines.pop();
          }

          if (lines.length < 2) {
            return reject(new Error('File appears to be empty or too short.'));
          }

          // Step 1: Detect delimiter
          var delimiter = detectDelimiter(lines);
          progress(onProgress, 25, 'Analyzing structure…');

          // Step 2: Find where numerical data starts
          var boundaries = detectDataBoundaries(lines, delimiter);
          var headerIndex = boundaries.headerIndex;
          var dataStartIndex = boundaries.dataStartIndex;

          if (dataStartIndex >= lines.length) {
            return reject(new Error('Could not find numerical data in this file.'));
          }

          // Step 3: Parse header row
          var headers = parseHeaderRow(lines[headerIndex], delimiter);
          progress(onProgress, 35, 'Parsing data rows…');

          // Step 4: Parse data asynchronously
          parseDataAsync(lines, dataStartIndex, delimiter, headers.length, onProgress)
            .then(function (data) {
              if (data.length === 0) {
                return reject(new Error('No valid numerical data found.'));
              }

              // Step 5: Extract metadata from header section
              var metadata = extractMetadata(lines, headerIndex);

              progress(onProgress, 100, 'Complete');

              resolve({
                headers: headers,
                data: data,
                metadata: metadata,
                delimiter: delimiterName(delimiter),
                headerIndex: headerIndex,
                dataStartIndex: dataStartIndex,
                totalRows: data.length,
                totalColumns: headers.length,
                fileName: file.name,
                fileSize: file.size,
                fileType: file.name.split('.').pop().toUpperCase()
              });
            })
            .catch(reject);
        })
        .catch(function () {
          reject(new Error('Failed to read the file. Please check the file format.'));
        });
    });
  }

  /* =============================================
   * Read file as text using FileReader
   * ============================================= */
  function readFileAsText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function (e) { resolve(e.target.result); };
      reader.onerror = function () { reject(new Error('FileReader error')); };
      reader.readAsText(file);
    });
  }

  /* =============================================
   * Detect the most likely delimiter
   * Samples lines from the middle of the file (most likely data area)
   * ============================================= */
  function detectDelimiter(lines) {
    // Sample from the latter half of the file (more likely to be data)
    var sampleStart = Math.max(0, Math.floor(lines.length * 0.4));
    var sampleEnd = Math.min(lines.length, sampleStart + 30);
    var sampleLines = lines.slice(sampleStart, sampleEnd).filter(function (l) {
      return l.trim().length > 0;
    });

    if (sampleLines.length === 0) {
      sampleLines = lines.filter(function (l) { return l.trim().length > 0; }).slice(0, 30);
    }

    var bestDelimiter = '\t';
    var bestScore = -1;

    DELIMITERS.forEach(function (delim) {
      var counts = sampleLines.map(function (line) {
        return line.split(delim).length;
      });

      var filtered = counts.filter(function (c) { return c > 1; });
      if (filtered.length === 0) return;

      // Calculate consistency: we want high column count with low variance
      var avg = filtered.reduce(function (a, b) { return a + b; }, 0) / filtered.length;
      var variance = filtered.reduce(function (sum, c) {
        return sum + Math.pow(c - avg, 2);
      }, 0) / filtered.length;
      var consistency = filtered.length / sampleLines.length;

      // Score formula: prefer high average columns, high consistency, low variance
      var score = (avg * consistency * consistency) / (1 + Math.sqrt(variance));

      if (score > bestScore) {
        bestScore = score;
        bestDelimiter = delim;
      }
    });

    return bestDelimiter;
  }

  /* =============================================
   * Detect header row index and data start index
   * Scans for the transition from text to numeric data
   * ============================================= */
  function detectDataBoundaries(lines, delimiter) {
    var headerIndex = 0;
    var dataStartIndex = 0;
    var consecutiveDataRows = 0;
    var requiredConsecutive = 3;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line === '') {
        consecutiveDataRows = 0;
        continue;
      }

      var fields = line.split(delimiter).map(function (f) { return f.trim(); });
      if (fields.length < 2) {
        consecutiveDataRows = 0;
        continue;
      }

      // Count numeric fields
      var numericCount = 0;
      for (var j = 0; j < fields.length; j++) {
        if (isNumeric(fields[j])) numericCount++;
      }

      // A row is "data" if at least 50% of fields are numeric AND at least 2 are numeric
      var isDataRow = numericCount >= Math.max(2, fields.length * 0.5);

      if (isDataRow) {
        consecutiveDataRows++;
        if (consecutiveDataRows >= requiredConsecutive) {
          dataStartIndex = i - consecutiveDataRows + 1;
          headerIndex = dataStartIndex - 1;

          // Skip empty lines backwards to find actual header
          while (headerIndex > 0 && lines[headerIndex].trim() === '') {
            headerIndex--;
          }

          // Validate: header should have same number of fields as data
          var headerFields = lines[headerIndex].split(delimiter);
          if (Math.abs(headerFields.length - fields.length) > 2) {
            // If header doesn't match, try one more line up
            if (headerIndex > 0) {
              var prevFields = lines[headerIndex - 1].split(delimiter);
              if (Math.abs(prevFields.length - fields.length) <= 2) {
                headerIndex = headerIndex - 1;
              }
            }
          }

          return { headerIndex: Math.max(0, headerIndex), dataStartIndex: dataStartIndex };
        }
      } else {
        consecutiveDataRows = 0;
      }
    }

    // Fallback: assume first line is header, second line starts data
    return { headerIndex: 0, dataStartIndex: 1 };
  }

  /* =============================================
   * Check if a string represents a number
   * Handles both dot and comma decimal separators
   * ============================================= */
  function isNumeric(str) {
    if (!str || str.trim() === '') return false;
    var cleaned = str.trim();
    // Remove surrounding quotes
    cleaned = cleaned.replace(/^["']|["']$/g, '');
    // Try as-is
    if (NUMBER_RE.test(cleaned)) return true;
    // Try replacing comma with dot
    var dotted = cleaned.replace(',', '.');
    return !isNaN(parseFloat(dotted)) && isFinite(dotted);
  }

  /* =============================================
   * Parse the header row into clean column names
   * ============================================= */
  function parseHeaderRow(line, delimiter) {
    if (!line) return ['Column 1', 'Column 2'];

    return line.split(delimiter).map(function (h, i) {
      var cleaned = h.trim().replace(/^["']|["']$/g, '');
      return cleaned || ('Column ' + (i + 1));
    });
  }

  /* =============================================
   * Parse data rows asynchronously in chunks
   * Yields to the main thread every chunkSize rows to keep UI responsive
   * ============================================= */
  function parseDataAsync(lines, startIndex, delimiter, expectedCols, onProgress) {
    return new Promise(function (resolve) {
      var data = [];
      var totalLines = lines.length - startIndex;
      var chunkSize = 8000; // Process 8K rows per chunk
      var currentIndex = startIndex;

      // Detect comma-as-decimal-separator (European format)
      var useCommaDecimal = detectCommaDecimal(lines, startIndex, delimiter);

      function processChunk() {
        var chunkEnd = Math.min(currentIndex + chunkSize, lines.length);

        for (var i = currentIndex; i < chunkEnd; i++) {
          var line = lines[i].trim();
          if (line === '') continue;

          var rawFields = line.split(delimiter);
          var fields = [];
          var validCount = 0;

          for (var j = 0; j < rawFields.length; j++) {
            var val = rawFields[j].trim().replace(/^["']|["']$/g, '');

            if (useCommaDecimal && delimiter !== ',') {
              val = val.replace(',', '.');
            }

            var num = parseFloat(val);
            if (!isNaN(num) && isFinite(num)) {
              fields.push(num);
              validCount++;
            } else {
              fields.push(null);
            }
          }

          // Skip rows that are mostly non-numeric (likely stray text)
          if (validCount < 2) continue;

          // Normalize column count
          while (fields.length < expectedCols) fields.push(null);
          if (fields.length > expectedCols) fields = fields.slice(0, expectedCols);

          data.push(fields);
        }

        currentIndex = chunkEnd;

        // Report progress
        var pct = 35 + ((currentIndex - startIndex) / totalLines) * 60;
        progress(onProgress, Math.min(pct, 95), 'Parsed ' + data.length + ' rows…');

        if (currentIndex < lines.length) {
          // Yield to main thread before next chunk
          setTimeout(processChunk, 0);
        } else {
          resolve(data);
        }
      }

      processChunk();
    });
  }

  /* =============================================
   * Detect European comma-decimal format
   * If delimiter is comma, we can't use comma for decimals
   * ============================================= */
  function detectCommaDecimal(lines, startIndex, delimiter) {
    if (delimiter === ',') return false;

    var commaDecimals = 0;
    var dotDecimals = 0;
    var sampleEnd = Math.min(lines.length, startIndex + 15);

    for (var i = startIndex; i < sampleEnd; i++) {
      var fields = lines[i].split(delimiter);
      for (var j = 0; j < fields.length; j++) {
        var f = fields[j].trim();
        if (/^-?\d+,\d+$/.test(f)) commaDecimals++;
        if (/^-?\d+\.\d+$/.test(f)) dotDecimals++;
      }
    }

    return commaDecimals > dotDecimals && dotDecimals === 0;
  }

  /* =============================================
   * Extract metadata key-value pairs from the header section
   * ============================================= */
  function extractMetadata(lines, headerIndex) {
    var metadata = {};
    var metaLines = lines.slice(0, Math.max(0, headerIndex));

    metaLines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) return;

      // Try common key-value separators: colon, equals, tab
      var match = trimmed.match(/^([^:=\t]{1,50})\s*[:\t=]\s*(.+)$/);
      if (match) {
        var key = match[1].trim();
        var value = match[2].trim();
        if (key && value && key.length < 50) {
          metadata[key] = value;
        }
      }
    });

    return metadata;
  }

  /* =============================================
   * Helper: human-readable delimiter name
   * ============================================= */
  function delimiterName(d) {
    switch (d) {
      case '\t': return 'Tab';
      case ',': return 'Comma';
      case ';': return 'Semicolon';
      case '|': return 'Pipe';
      case ' ': return 'Space';
      default: return 'Unknown';
    }
  }

  /* =============================================
   * Helper: progress callback wrapper
   * ============================================= */
  function progress(fn, pct, msg) {
    if (typeof fn === 'function') fn(pct, msg);
  }

  /* ---- Public API ---- */
  return {
    parse: parse
  };
})();
