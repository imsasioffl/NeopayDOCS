if (testdata && typeof testdata === 'object') {
  data = testdata;
} else {
  let jsonText = String(testdata);

  try {
    data = JSON.parse(jsonText);
  } catch (firstError) {
    // Handle Windows paths containing single backslashes.
    // Convert single "\" to JSON-safe "\\" only when parsing fails.
    jsonText = jsonText.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');

    try {
      data = JSON.parse(jsonText);
    } catch (secondError) {
      return 'Failed. testdata is not valid JSON: ' + secondError.message;
    }
  }
}
