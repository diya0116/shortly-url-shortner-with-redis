// ============================================================================
// FRONTEND JAVASCRIPT (Shortly Dashboard)
// ============================================================================
// Responsibilities:
// 1. Submit long URLs to POST /api/shorten and display the generated short URL.
// 2. Fetch and render the URL history table from GET /api/urls.
// 3. Handle copy-to-clipboard and delete actions (DELETE /api/urls/:shortCode).
// 4. Show clean loading, empty, and error states.

const shortenForm = document.getElementById('shorten-form');
const urlInput = document.getElementById('url-input');
const expirySelect = document.getElementById('expiry-select');
const submitBtn = document.getElementById('submit-btn');
const formError = document.getElementById('form-error');

const resultBox = document.getElementById('result-box');
const resultLink = document.getElementById('result-link');
const copyResultBtn = document.getElementById('copy-result-btn');

const refreshBtn = document.getElementById('refresh-btn');
const historyLoading = document.getElementById('history-loading');
const historyError = document.getElementById('history-error');
const historyEmpty = document.getElementById('history-empty');
const tableWrapper = document.getElementById('table-wrapper');
const urlTableBody = document.getElementById('url-table-body');

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function formatDate(dateString) {
  if (!dateString) return '-';
  const date = new Date(dateString);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function showFormError(message) {
  formError.textContent = message;
  formError.classList.remove('hidden');
}

function clearFormError() {
  formError.textContent = '';
  formError.classList.add('hidden');
}

async function copyToClipboard(text, buttonElement) {
  try {
    await navigator.clipboard.writeText(text);
    const originalText = buttonElement.textContent;
    buttonElement.textContent = 'Copied';
    setTimeout(() => {
      buttonElement.textContent = originalText;
    }, 1500);
  } catch (error) {
    alert('Could not copy to clipboard. Please copy the link manually.');
  }
}

// ============================================================================
// URL SHORTENING (POST /api/shorten)
// ============================================================================

shortenForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormError();
  resultBox.classList.add('hidden');

  const originalUrl = urlInput.value.trim();
  const expiry = expirySelect.value;

  if (!originalUrl) {
    showFormError('Please enter a URL to shorten.');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Shortening...';

  try {
    const response = await fetch('/api/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ originalUrl, expiry }),
    });

    const data = await response.json();

    if (!response.ok) {
      showFormError(data.error || 'Failed to shorten URL.');
      return;
    }

    // Display the newly created short URL
    resultLink.href = data.shortUrl;
    resultLink.textContent = data.shortUrl;
    resultBox.classList.remove('hidden');

    // Clear input and refresh the history table
    urlInput.value = '';
    await loadUrlHistory();
  } catch (error) {
    showFormError('Unable to reach the server. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Shorten URL';
  }
});

copyResultBtn.addEventListener('click', () => {
  copyToClipboard(resultLink.textContent, copyResultBtn);
});

// ============================================================================
// URL HISTORY (GET /api/urls & DELETE /api/urls/:shortCode)
// ============================================================================

async function loadUrlHistory() {
  historyLoading.classList.remove('hidden');
  historyError.classList.add('hidden');
  historyEmpty.classList.add('hidden');
  tableWrapper.classList.add('hidden');

  try {
    const response = await fetch('/api/urls');
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to load URL history.');
    }

    renderUrlTable(data.urls || []);
  } catch (error) {
    historyError.textContent = error.message || 'Unable to load URL history.';
    historyError.classList.remove('hidden');
  } finally {
    historyLoading.classList.add('hidden');
  }
}

function renderUrlTable(urls) {
  urlTableBody.innerHTML = '';

  if (urls.length === 0) {
    historyEmpty.classList.remove('hidden');
    return;
  }

  urls.forEach((item) => {
    const row = document.createElement('tr');

    // 1. Original URL
    const originalCell = document.createElement('td');
    originalCell.className = 'original-url-cell';
    const originalLink = document.createElement('a');
    originalLink.href = item.originalUrl;
    originalLink.target = '_blank';
    originalLink.rel = 'noopener noreferrer';
    originalLink.textContent = item.originalUrl;
    originalLink.title = item.originalUrl;
    originalCell.appendChild(originalLink);

    // 2. Short URL
    const shortCell = document.createElement('td');
    shortCell.className = 'short-url-cell';
    const shortLink = document.createElement('a');
    shortLink.href = item.shortUrl;
    shortLink.target = '_blank';
    shortLink.rel = 'noopener noreferrer';
    shortLink.textContent = item.shortUrl;
    shortCell.appendChild(shortLink);

    // 3. Created Date
    const createdCell = document.createElement('td');
    createdCell.textContent = formatDate(item.createdAt);

    // 4. Expiry
    const expiryCell = document.createElement('td');
    if (!item.expiresAt) {
      expiryCell.textContent = 'Never';
    } else if (item.isExpired) {
      expiryCell.textContent = 'Expired';
      expiryCell.className = 'expired-badge';
    } else {
      expiryCell.textContent = formatDate(item.expiresAt);
    }

    // 5. Clicks
    const clicksCell = document.createElement('td');
    clicksCell.textContent = String(item.clicks);

    // 6. Actions (Copy / Delete)
    const actionsCell = document.createElement('td');
    actionsCell.className = 'actions-cell';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-small';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', () => copyToClipboard(item.shortUrl, copyBtn));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-small btn-delete';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteUrl(item.shortCode));

    actionsCell.appendChild(copyBtn);
    actionsCell.appendChild(deleteBtn);

    row.appendChild(originalCell);
    row.appendChild(shortCell);
    row.appendChild(createdCell);
    row.appendChild(expiryCell);
    row.appendChild(clicksCell);
    row.appendChild(actionsCell);

    urlTableBody.appendChild(row);
  });

  tableWrapper.classList.remove('hidden');
}

async function deleteUrl(shortCode) {
  try {
    const response = await fetch(`/api/urls/${encodeURIComponent(shortCode)}`, {
      method: 'DELETE',
    });

    if (!response.ok) {
      const data = await response.json();
      alert(data.error || 'Failed to delete URL.');
      return;
    }

    await loadUrlHistory();
  } catch (error) {
    alert('Unable to reach the server.');
  }
}

refreshBtn.addEventListener('click', loadUrlHistory);

// Load URL history when the page first opens
loadUrlHistory();
