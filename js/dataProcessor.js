/**
 * =============================================
 * UTM Data Analyzer — Data Processor Module
 * =============================================
 * Performs engineering calculations on UTM test data:
 *  - Maximum Load
 *  - Ultimate Tensile Strength (UTS)
 *  - Yield Point (0.2% offset method)
 *  - Young's Modulus (linear regression on elastic region)
 *  - Fracture Point (sudden load drop detection)
 *  - Maximum Stress / Strain
 *  - Total Elongation
 */
var UTM = UTM || {};

UTM.DataProcessor = (function () {
  'use strict';

  /* =============================================
   * PUBLIC: analyze(columns, units)
   * columns = { stress[], strain[], load[], extension[], time[] }
   * units   = { stress: 'MPa', strain: '%', load: 'N', ... }
   * Returns object with all calculated engineering properties
   * ============================================= */
  function analyze(columns, units) {
    var results = {};
    var stress = columns.stress;
    var strain = columns.strain;
    var load = columns.load;
    var extension = columns.extension;

    // ---- Maximum Load ----
    if (load && load.length > 0) {
      var maxLoadVal = arrayMax(load);
      var maxLoadIdx = load.indexOf(maxLoadVal);
      results.maxLoad = {
        value: maxLoadVal,
        unit: units.load || 'N',
        index: maxLoadIdx,
        label: 'Maximum Load',
        color: '#3b82f6',
        highlightClass: 'highlight'
      };
    }

    // ---- Maximum Stress (also used as UTS) ----
    if (stress && stress.length > 0) {
      var maxStressVal = arrayMax(stress);
      var maxStressIdx = stress.indexOf(maxStressVal);

      results.maxStress = {
        value: maxStressVal,
        unit: units.stress || 'MPa',
        index: maxStressIdx,
        label: 'Maximum Stress',
        color: '#8b5cf6',
        highlightClass: 'highlight-purple'
      };

      results.uts = {
        value: maxStressVal,
        unit: units.stress || 'MPa',
        index: maxStressIdx,
        strain: strain ? strain[maxStressIdx] : null,
        strainUnit: units.strain || '%',
        label: 'Ultimate Tensile Strength',
        color: '#ef4444',
        highlightClass: 'highlight-red'
      };
    }

    // ---- Maximum Strain ----
    if (strain && strain.length > 0) {
      var maxStrainVal = arrayMax(strain);
      var maxStrainIdx = strain.indexOf(maxStrainVal);
      results.maxStrain = {
        value: maxStrainVal,
        unit: units.strain || '%',
        index: maxStrainIdx,
        label: 'Maximum Strain',
        color: '#06b6d4',
        highlightClass: 'highlight'
      };
    }

    // ---- Young's Modulus (from elastic region) ----
    if (stress && strain && stress.length > 10) {
      var ym = calculateYoungsModulus(stress, strain, units);
      if (ym) {
        results.youngsModulus = ym;
      }
    }

    // ---- Yield Point (0.2% offset method) ----
    if (stress && strain && stress.length > 10 && results.youngsModulus) {
      var yp = calculateYieldPoint(stress, strain, results.youngsModulus, units);
      if (yp) {
        results.yieldPoint = yp;
      }
    }

    // ---- Fracture Point ----
    if (stress && stress.length > 5) {
      var fp = detectFracturePoint(stress, strain, load, extension, units);
      if (fp) {
        results.fracturePoint = fp;
      }
    }

    // ---- Total Elongation ----
    if (extension && extension.length > 0) {
      var maxExt = arrayMax(extension);
      results.totalElongation = {
        value: maxExt,
        unit: units.extension || 'mm',
        label: 'Total Elongation',
        color: '#10b981',
        highlightClass: 'highlight-green'
      };
    }

    // ---- Elongation at Break (from strain) ----
    if (strain && strain.length > 0 && results.fracturePoint && results.fracturePoint.index !== undefined) {
      var breakIdx = results.fracturePoint.index;
      if (breakIdx >= 0 && breakIdx < strain.length) {
        results.elongationAtBreak = {
          value: strain[breakIdx],
          unit: units.strain || '%',
          label: 'Elongation at Break',
          color: '#f59e0b',
          highlightClass: 'highlight-amber'
        };
      }
    }

    return results;
  }

  /* =============================================
   * Calculate Young's Modulus
   * Uses linear regression on the elastic region of the stress-strain curve.
   * Strategy: incrementally fit longer segments and track R² to find the
   * longest segment that remains highly linear (R² > 0.995).
   * ============================================= */
  function calculateYoungsModulus(stress, strain, units) {
    // Convert strain to absolute (mm/mm) if it's in percentage
    var strainAbs = convertStrainToAbsolute(strain, units.strain);

    // We need at least a few data points
    var len = Math.min(stress.length, strainAbs.length);
    if (len < 10) return null;

    // Skip initial zero/near-zero values (toe region / slack)
    var startIdx = 0;
    var maxStress = arrayMax(stress);
    var toeThreshold = maxStress * 0.01;
    for (var s = 0; s < len; s++) {
      if (stress[s] > toeThreshold && strainAbs[s] > 0) {
        startIdx = s;
        break;
      }
    }

    // Search for the longest linear region
    var maxSearchEnd = Math.min(len, startIdx + Math.floor((len - startIdx) * 0.4));
    var bestEnd = startIdx + 10;
    var bestR2 = 0;
    var bestFit = null;

    // Step through increasing window sizes
    var step = Math.max(1, Math.floor((maxSearchEnd - startIdx) / 60));

    for (var end = startIdx + 8; end <= maxSearchEnd; end += step) {
      var subStrain = strainAbs.slice(startIdx, end);
      var subStress = stress.slice(startIdx, end);

      var fit = linearRegression(subStrain, subStress);

      if (fit.r2 >= 0.995 && fit.slope > 0) {
        if (end > bestEnd || fit.r2 > bestR2) {
          bestEnd = end;
          bestR2 = fit.r2;
          bestFit = fit;
        }
      } else if (bestR2 > 0.995 && fit.r2 < 0.985) {
        // We've moved past the elastic region
        break;
      }
    }

    if (!bestFit || bestFit.slope <= 0 || bestEnd - startIdx < 5) return null;

    // Determine appropriate unit for modulus
    var modValue = bestFit.slope;
    var modUnit = units.stress || 'MPa';

    if (modValue > 1000 && modUnit === 'MPa') {
      modValue = modValue / 1000;
      modUnit = 'GPa';
    }

    return {
      value: modValue,
      unit: modUnit,
      label: "Young's Modulus",
      color: '#f59e0b',
      highlightClass: 'highlight-amber',
      elasticRegionStart: startIdx,
      elasticRegionEnd: bestEnd,
      r2: bestR2,
      slope: bestFit.slope,        // Slope in stress-unit / absolute-strain
      intercept: bestFit.intercept
    };
  }

  /* =============================================
   * Calculate Yield Point using 0.2% offset method
   *
   * The offset line is: σ_offset = E × (ε - 0.002)
   * The yield point is where this line intersects the stress-strain curve.
   * ============================================= */
  function calculateYieldPoint(stress, strain, ymResult, units) {
    var strainAbs = convertStrainToAbsolute(strain, units.strain);
    var E = ymResult.slope; // Young's modulus in stress/absolute-strain
    var offset = 0.002; // 0.2% = 0.002 in absolute strain

    var len = Math.min(stress.length, strainAbs.length);

    // Scan the curve for intersection with the offset line
    for (var i = 1; i < len; i++) {
      var offsetStress_prev = E * (strainAbs[i - 1] - offset);
      var offsetStress_curr = E * (strainAbs[i] - offset);

      // Skip if offset line is still negative (before it starts)
      if (offsetStress_curr <= 0) continue;

      // Check for intersection: curve crosses below the offset line
      var diff_prev = stress[i - 1] - offsetStress_prev;
      var diff_curr = stress[i] - offsetStress_curr;

      if (diff_prev >= 0 && diff_curr <= 0) {
        // Interpolate the exact intersection
        var denom = diff_prev - diff_curr;
        var t = (denom !== 0) ? diff_prev / denom : 0.5;
        t = Math.max(0, Math.min(1, t));

        var yieldStrain = strain[i - 1] + t * (strain[i] - strain[i - 1]);
        var yieldStress = stress[i - 1] + t * (stress[i] - stress[i - 1]);

        // Sanity check: yield should be less than UTS
        var maxStress = arrayMax(stress);
        if (yieldStress > maxStress * 0.98) continue;

        return {
          value: yieldStress,
          strain: yieldStrain,
          unit: units.stress || 'MPa',
          strainUnit: units.strain || '%',
          index: i,
          label: 'Yield Point (0.2% Offset)',
          color: '#10b981',
          highlightClass: 'highlight-green'
        };
      }
    }

    // Fallback: Proportional Limit method
    return findProportionalLimit(stress, strain, strainAbs, E, units);
  }

  /* =============================================
   * Fallback: find proportional limit
   * Where the curve deviates >5% from the elastic line
   * ============================================= */
  function findProportionalLimit(stress, strain, strainAbs, E, units) {
    var len = Math.min(stress.length, strainAbs.length);

    for (var i = 5; i < len; i++) {
      if (strainAbs[i] <= 0) continue;
      var expected = E * strainAbs[i];
      if (expected <= 0) continue;

      var deviation = Math.abs(stress[i] - expected) / expected;

      if (deviation > 0.05) {
        return {
          value: stress[i],
          strain: strain[i],
          unit: units.stress || 'MPa',
          strainUnit: units.strain || '%',
          index: i,
          label: 'Yield Point (Proportional Limit)',
          color: '#10b981',
          highlightClass: 'highlight-green'
        };
      }
    }

    return null;
  }

  /* =============================================
   * Detect Fracture Point
   * Looks for a sudden drop in stress near the end of the test.
   * If no clear drop is found, uses the last data point.
   * ============================================= */
  function detectFracturePoint(stress, strain, load, extension, units) {
    var maxVal = arrayMax(stress);
    var maxIdx = stress.indexOf(maxVal);

    // Scan after UTS for a significant drop
    for (var i = maxIdx + 1; i < stress.length - 1; i++) {
      var dropRate = (stress[i] - stress[i + 1]) / maxVal;

      // A drop of >10% of UTS in a single step suggests fracture
      if (dropRate > 0.10) {
        // Verify: check if remaining data stays significantly lower
        var remaining = stress.slice(i + 1);
        if (remaining.length === 0) continue;

        var remainingMax = arrayMax(remaining);

        if (remainingMax < maxVal * 0.7 || i > stress.length * 0.6) {
          return {
            value: stress[i],
            unit: units.stress || 'MPa',
            index: i,
            strain: strain ? strain[i] : null,
            strainUnit: units.strain || '%',
            extension: extension ? extension[i] : null,
            extensionUnit: units.extension || 'mm',
            load: load ? load[i] : null,
            loadUnit: units.load || 'N',
            label: 'Fracture Point',
            color: '#ef4444',
            highlightClass: 'highlight-red'
          };
        }
      }
    }

    // Fallback: use the last data point as fracture
    var lastIdx = stress.length - 1;
    return {
      value: stress[lastIdx],
      unit: units.stress || 'MPa',
      index: lastIdx,
      strain: strain ? strain[lastIdx] : null,
      strainUnit: units.strain || '%',
      extension: extension ? extension[lastIdx] : null,
      extensionUnit: units.extension || 'mm',
      load: load ? load[lastIdx] : null,
      loadUnit: units.load || 'N',
      label: 'Fracture Point (End of Test)',
      color: '#ef4444',
      highlightClass: 'highlight-red'
    };
  }

  /* =============================================
   * Linear Regression (Ordinary Least Squares)
   * Input: arrays x and y of equal length
   * Returns: { slope, intercept, r2 }
   * ============================================= */
  function linearRegression(x, y) {
    var n = Math.min(x.length, y.length);
    if (n < 2) return { slope: 0, intercept: 0, r2: 0 };

    var sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;

    for (var i = 0; i < n; i++) {
      sumX  += x[i];
      sumY  += y[i];
      sumXY += x[i] * y[i];
      sumX2 += x[i] * x[i];
      sumY2 += y[i] * y[i];
    }

    var denom = n * sumX2 - sumX * sumX;
    if (Math.abs(denom) < 1e-15) return { slope: 0, intercept: 0, r2: 0 };

    var slope = (n * sumXY - sumX * sumY) / denom;
    var intercept = (sumY - slope * sumX) / n;

    // R² (coefficient of determination)
    var yMean = sumY / n;
    var ssRes = 0, ssTot = 0;

    for (var j = 0; j < n; j++) {
      var predicted = slope * x[j] + intercept;
      ssRes += (y[j] - predicted) * (y[j] - predicted);
      ssTot += (y[j] - yMean) * (y[j] - yMean);
    }

    var r2 = ssTot > 1e-15 ? 1 - ssRes / ssTot : 0;

    return { slope: slope, intercept: intercept, r2: r2 };
  }

  /* =============================================
   * Utility: Convert strain array to absolute (mm/mm)
   * If the unit is '%', divide by 100
   * ============================================= */
  function convertStrainToAbsolute(strain, unit) {
    if (!strain) return [];
    if (unit === '%' || unit === 'percent') {
      return strain.map(function (s) { return s / 100; });
    }
    return strain.slice(); // Already in mm/mm or similar absolute unit
  }

  /* =============================================
   * Utility: Find max of an array
   * Uses chunked approach for very large arrays (avoids stack overflow)
   * ============================================= */
  function arrayMax(arr) {
    if (arr.length === 0) return 0;

    // For large arrays, Math.max.apply can cause stack overflow
    if (arr.length > 50000) {
      var max = -Infinity;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] > max) max = arr[i];
      }
      return max;
    }

    return Math.max.apply(null, arr);
  }

  /* ---- Public API ---- */
  return {
    analyze: analyze,
    linearRegression: linearRegression
  };
})();
