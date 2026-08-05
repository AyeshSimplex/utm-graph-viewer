/**
 * =============================================
 * UTM Data Analyzer — Column Mapper Module
 * =============================================
 * Automatically detects UTM data columns using intelligent pattern matching.
 * Supports naming conventions from: Instron, Shimadzu, MTS, Zwick/Roell,
 * Tinius Olsen, and other common UTM manufacturers.
 *
 * Column types detected:
 *  - Time (s, min)
 *  - Load / Force (N, kN, lbf, kgf)
 *  - Extension / Displacement (mm, cm, in)
 *  - Stress (MPa, GPa, psi, ksi)
 *  - Strain (%, mm/mm, in/in)
 */
var UTM = UTM || {};

UTM.ColumnMapper = (function () {
  'use strict';

  /* =============================================
   * Column type definitions with keywords and regex patterns
   * Each type has:
   *  - label: Human-readable name
   *  - unit: Default unit
   *  - keywords: Strings to match (case-insensitive)
   *  - patterns: Regex patterns for more flexible matching
   * ============================================= */
  var COLUMN_TYPES = {
    time: {
      label: 'Time',
      unit: 's',
      icon: '⏱',
      keywords: [
        'time', 'elapsed time', 'elapsed', 'duration', 'test time',
        'zeit', 'temps', 'seconds', 'sec', 'time(s)', 'time (s)',
        'time(sec)', 'time (sec)', 'time(min)', 'time (min)'
      ],
      patterns: [
        /\btime\b/i, /\belapsed\b/i, /\bduration\b/i,
        /\bsec(?:onds?)?\b/i, /\bzeit\b/i, /\btemps\b/i,
        /\bt\s*[\(\[]\s*(?:s|sec|min)/i
      ]
    },
    load: {
      label: 'Load / Force',
      unit: 'N',
      icon: '⚖',
      keywords: [
        'load', 'force', 'axial force', 'tensile force', 'compressive force',
        'load (n)', 'load (kn)', 'force (n)', 'force (kn)', 'load(n)',
        'load(kn)', 'kraft', 'charge', 'standard force', 'channel force',
        'f(n)', 'f(kn)', 'f (n)', 'f (kn)', 'fn', 'fkn'
      ],
      patterns: [
        /\bload\b/i, /\bforce\b/i, /\bkraft\b/i, /\bcharge\b/i,
        /\bf\s*[\(\[]\s*(?:k?n|lbf|kgf)/i,
        /\baxial\s*(?:force|load)\b/i,
        /\bstandard\s*force\b/i,
        /\bchannel\s*(?:force|load)\b/i
      ]
    },
    extension: {
      label: 'Extension / Displacement',
      unit: 'mm',
      icon: '↔',
      keywords: [
        'extension', 'displacement', 'disp', 'stroke', 'position',
        'elongation', 'crosshead', 'crosshead position', 'crosshead travel',
        'travel', 'weg', 'extension (mm)', 'displacement (mm)',
        'axial displacement', 'axial extension', 'deformation',
        'deflection', 'piston position', 'actuator position'
      ],
      patterns: [
        /\bextension\b/i, /\bdisplacement\b/i, /\bdisp\b/i,
        /\bstroke\b/i, /\bposition\b/i, /\belongation\b/i,
        /\bcrosshead\b/i, /\btravel\b/i, /\bweg\b/i,
        /\bdeflection\b/i, /\bdeformation\b/i,
        /\baxial\s*(?:disp|ext)/i,
        /\bactuator\b/i, /\bpiston\b/i
      ]
    },
    stress: {
      label: 'Stress',
      unit: 'MPa',
      icon: 'σ',
      keywords: [
        'stress', 'tensile stress', 'eng stress', 'engineering stress',
        'true stress', 'stress (mpa)', 'stress (gpa)', 'stress (psi)',
        'sigma', 'spannung', 'contrainte', 'nominal stress',
        'tensile str', 'comp stress', 'compressive stress',
        'stress(mpa)', 'stress(gpa)'
      ],
      patterns: [
        /\bstress\b/i, /\bsigma\b/i, /\bspannung\b/i,
        /\bcontrainte\b/i, /\bmpa\b/i,
        /[σΣ]/, /\btensile\s*str/i
      ]
    },
    strain: {
      label: 'Strain',
      unit: '%',
      icon: 'ε',
      keywords: [
        'strain', 'tensile strain', 'eng strain', 'engineering strain',
        'true strain', 'strain (%)', 'strain (mm/mm)', 'strain (in/in)',
        'epsilon', 'dehnung', 'deformation', 'strain(%)',
        'axial strain', 'nominal strain'
      ],
      patterns: [
        /\bstrain\b/i, /\bepsilon\b/i, /\bdehnung\b/i,
        /[εΕ]/, /\bmm\s*\/\s*mm\b/i, /\bin\s*\/\s*in\b/i
      ]
    }
  };

  /* =============================================
   * Unit patterns for auto-detection from header text
   * ============================================= */
  var UNIT_PATTERNS = {
    // Force units
    'kN':  /\bkn\b/i,
    'N':   /(?:^|\W)n(?:\W|$)/i,
    'lbf': /\blbf?\b/i,
    'kgf': /\bkgf\b/i,
    // Length units
    'mm':  /\bmm\b/i,
    'cm':  /\bcm\b/i,
    'in':  /\bin\.?\b/i,
    'm':   /(?:^|\W)m(?:\W|$)/i,
    // Stress units
    'GPa': /\bgpa\b/i,
    'MPa': /\bmpa\b/i,
    'ksi': /\bksi\b/i,
    'psi': /\bpsi\b/i,
    // Strain units
    'mm/mm': /mm\s*\/\s*mm/i,
    'in/in': /in\s*\/\s*in/i,
    '%':     /%|percent/i,
    // Time units
    'min':   /\bmin(?:utes?)?\b/i,
    's':     /\bsec(?:onds?)?\b|\bs\b/i
  };

  /* Priority for unit matching (check more specific patterns first) */
  var UNIT_PRIORITY = {
    load:      ['kN', 'N', 'lbf', 'kgf'],
    extension: ['mm', 'cm', 'in', 'm'],
    stress:    ['GPa', 'MPa', 'ksi', 'psi'],
    strain:    ['mm/mm', 'in/in', '%'],
    time:      ['min', 's']
  };

  /* =============================================
   * PUBLIC: autoDetect(headers)
   * Returns { mapping: { type: colIndex }, units: { type: unitStr } }
   * ============================================= */
  function autoDetect(headers) {
    var scores = {};   // { colType: [{ index, score }] }
    var mapping = {};
    var units = {};

    // Score every header against every column type
    for (var i = 0; i < headers.length; i++) {
      var header = headers[i].toLowerCase().trim();

      for (var type in COLUMN_TYPES) {
        if (!COLUMN_TYPES.hasOwnProperty(type)) continue;
        var config = COLUMN_TYPES[type];
        var score = 0;

        // Keyword matching
        for (var k = 0; k < config.keywords.length; k++) {
          var keyword = config.keywords[k];
          if (header === keyword) {
            score += 200; // Exact match: highest priority
          } else if (header.indexOf(keyword) !== -1) {
            score += keyword.length * 5; // Longer partial matches score higher
          }
        }

        // Regex pattern matching
        for (var p = 0; p < config.patterns.length; p++) {
          if (config.patterns[p].test(header)) {
            score += 50;
          }
        }

        if (score > 0) {
          if (!scores[type]) scores[type] = [];
          scores[type].push({ index: i, score: score });
        }
      }
    }

    // Resolve: pick highest-scoring column for each type, avoiding duplicates
    var usedIndices = {};

    // Sort types by their best score (descending) to resolve conflicts
    var sortedTypes = Object.keys(scores).sort(function (a, b) {
      var bestA = Math.max.apply(null, scores[a].map(function (s) { return s.score; }));
      var bestB = Math.max.apply(null, scores[b].map(function (s) { return s.score; }));
      return bestB - bestA;
    });

    sortedTypes.forEach(function (type) {
      // Sort candidates by score descending
      var candidates = scores[type].sort(function (a, b) { return b.score - a.score; });

      for (var c = 0; c < candidates.length; c++) {
        var idx = candidates[c].index;
        if (!usedIndices[idx]) {
          mapping[type] = idx;
          usedIndices[idx] = true;
          break;
        }
      }
    });

    // Detect units for each mapped column
    for (var type in mapping) {
      if (mapping.hasOwnProperty(type)) {
        units[type] = detectUnit(headers[mapping[type]], type);
      }
    }

    return { mapping: mapping, units: units };
  }

  /* =============================================
   * Detect the unit from a header string
   * ============================================= */
  function detectUnit(header, type) {
    var priority = UNIT_PRIORITY[type] || [];

    // Check in priority order (specific units first)
    for (var i = 0; i < priority.length; i++) {
      var unit = priority[i];
      if (UNIT_PATTERNS[unit] && UNIT_PATTERNS[unit].test(header)) {
        return unit;
      }
    }

    // Check parenthesized unit: e.g., "Load (kN)" or "Stress [MPa]"
    var unitMatch = header.match(/[\(\[]\s*([^\)\]]+)\s*[\)\]]/);
    if (unitMatch) {
      var extracted = unitMatch[1].trim();
      for (var u in UNIT_PATTERNS) {
        if (UNIT_PATTERNS.hasOwnProperty(u) && UNIT_PATTERNS[u].test(extracted)) {
          return u;
        }
      }
      // If we found something in parentheses but couldn't match a known unit,
      // return it as-is (it might be a valid unit we don't have a pattern for)
      if (extracted.length <= 10) return extracted;
    }

    // Return default unit for the column type
    return COLUMN_TYPES[type] ? COLUMN_TYPES[type].unit : '';
  }

  /* =============================================
   * Extract a single column of data by index
   * Returns array of numbers (nulls filtered out)
   * ============================================= */
  function extractColumn(data, index) {
    if (index === undefined || index === null || index < 0) return null;
    var result = [];
    for (var i = 0; i < data.length; i++) {
      var val = data[i][index];
      if (val !== null && val !== undefined && !isNaN(val)) {
        result.push(val);
      }
    }
    return result.length > 0 ? result : null;
  }

  /* =============================================
   * Extract aligned data for two columns
   * Returns only rows where BOTH columns have valid values
   * ============================================= */
  function extractAlignedColumns(data, indexX, indexY) {
    if (indexX === undefined || indexY === undefined ||
        indexX === null || indexY === null ||
        indexX < 0 || indexY < 0) {
      return { x: null, y: null };
    }

    var x = [], y = [];
    for (var i = 0; i < data.length; i++) {
      var vx = data[i][indexX];
      var vy = data[i][indexY];
      if (vx !== null && vy !== null && !isNaN(vx) && !isNaN(vy)) {
        x.push(vx);
        y.push(vy);
      }
    }

    return { x: x.length > 0 ? x : null, y: y.length > 0 ? y : null };
  }

  /* =============================================
   * Get list of column types for the mapping UI
   * ============================================= */
  function getColumnTypes() {
    var result = [];
    for (var key in COLUMN_TYPES) {
      if (COLUMN_TYPES.hasOwnProperty(key)) {
        result.push({
          key: key,
          label: COLUMN_TYPES[key].label,
          icon: COLUMN_TYPES[key].icon,
          defaultUnit: COLUMN_TYPES[key].unit
        });
      }
    }
    return result;
  }

  /* ---- Public API ---- */
  return {
    autoDetect: autoDetect,
    extractColumn: extractColumn,
    extractAlignedColumns: extractAlignedColumns,
    getColumnTypes: getColumnTypes,
    COLUMN_TYPES: COLUMN_TYPES
  };
})();
