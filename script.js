const inputElement = document.getElementById('message');
const charCountElement = document.getElementById('charCount');
const previewTextElement = document.getElementById('previewText');
const clearButton = document.getElementById('clearBtn');

function updateUIFromInputValue() {
  const currentValue = inputElement.value ?? '';
  charCountElement.textContent = String(currentValue.length);
  previewTextElement.textContent = currentValue;
}

inputElement.addEventListener('input', updateUIFromInputValue);

clearButton.addEventListener('click', () => {
  inputElement.value = '';
  updateUIFromInputValue();
  inputElement.focus();
});

// Initialize on first load in case of autofill
updateUIFromInputValue();

