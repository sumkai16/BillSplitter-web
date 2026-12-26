// Helper to distribute amount equally and handle remainders cleanly (e.g. 10000 / 3)
export function distributeEqually(amount, keys) {
  const result = {};
  if (keys.length === 0 || Number(amount) <= 0) return result;
  
  const totalAmount = Number(amount);
  const equalAmount = Math.floor((totalAmount / keys.length) * 100) / 100;
  
  keys.forEach((k) => { result[k] = equalAmount; });
  
  const sum = equalAmount * keys.length;
  let remainder = totalAmount - sum;
  remainder = Math.round(remainder * 100) / 100; // Drop floating artifacts
  
  if (remainder !== 0) {
    result[keys[0]] = Math.round((result[keys[0]] + remainder) * 100) / 100;
  }
  
  // Format precisely for form inputs
  Object.keys(result).forEach((k) => {
    result[k] = result[k].toFixed(2);
  });
  
  return result;
}
