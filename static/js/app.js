document.addEventListener('DOMContentLoaded', () => {
  const notesContainer = document.getElementById('notes-container');
  const refreshBtn = document.getElementById('refresh-btn');
  const feedStatus = document.getElementById('feed-status');
  const cacheIndicator = document.getElementById('cache-indicator');
  const tweetDialog = document.getElementById('tweetDialog');
  const tweetTextarea = document.getElementById('tweet-textarea');
  const charCounter = document.getElementById('char-counter');
  const previewTextRendered = document.getElementById('preview-text-rendered');
  const postTweetBtn = document.getElementById('post-tweet-btn');

  let activeTweetText = "";

  // 1. Fallback for <dialog closedby="any"> (for Safari or older engines)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    tweetDialog.addEventListener('click', (event) => {
      if (event.target !== tweetDialog) return;
      const rect = tweetDialog.getBoundingClientRect();
      const isDialogContent = (
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      );
      if (!isDialogContent) {
        tweetDialog.close();
      }
    });
  }

  // 2. Fetch and render releases
  async function fetchReleases(forceRefresh = false) {
    try {
      showLoadingState();
      
      const url = forceRefresh ? '/api/releases?refresh=true' : '/api/releases';
      const response = await fetch(url);
      const data = await response.json();
      
      if (data.status === 'success') {
        // Handle cache headers (indicated by custom response headers or backend indicators)
        const isFromCache = response.headers.get('X-From-Cache') === 'true';
        updateHeaderStatus(data.updated, isFromCache);
        renderReleases(data.releases);
      } else {
        renderError(data.message || 'An error occurred while fetching release notes.');
      }
    } catch (error) {
      console.error('Fetch error:', error);
      renderError('Could not connect to the server. Please verify Flask is running.');
    } finally {
      hideLoadingState();
    }
  }

  function showLoadingState() {
    refreshBtn.classList.add('loading');
    refreshBtn.disabled = true;
    notesContainer.innerHTML = `
      <div class="loading-state" id="global-loading">
        <div class="loader"></div>
        <p>Fetching latest updates from Google Cloud...</p>
      </div>
    `;
  }

  function hideLoadingState() {
    refreshBtn.classList.remove('loading');
    refreshBtn.disabled = false;
  }

  function updateHeaderStatus(updatedTime, isCached) {
    if (updatedTime) {
      // Parse updated date/time for readability
      try {
        const date = new Date(updatedTime);
        feedStatus.textContent = `Last updated: ${date.toLocaleString()}`;
      } catch (e) {
        feedStatus.textContent = `Last updated: ${updatedTime}`;
      }
    } else {
      feedStatus.textContent = 'Feed loaded successfully';
    }

    if (isCached) {
      cacheIndicator.style.display = 'inline-block';
      cacheIndicator.textContent = 'Cached';
    } else {
      cacheIndicator.style.display = 'inline-block';
      cacheIndicator.textContent = 'Fresh';
      // Fade it out after a few seconds
      setTimeout(() => {
        cacheIndicator.style.display = 'none';
      }, 5000);
    }
  }

  function renderReleases(releases) {
    if (!releases || releases.length === 0) {
      notesContainer.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <h3>No Release Notes Found</h3>
          <p>No recent BigQuery release notes could be retrieved.</p>
        </div>
      `;
      return;
    }

    notesContainer.innerHTML = '';
    
    releases.forEach(release => {
      // Create a section container for each release day
      const dateSection = document.createElement('section');
      dateSection.className = 'release-group';
      
      const dateHeading = document.createElement('h2');
      dateHeading.className = 'group-title';
      dateHeading.textContent = release.date;
      dateSection.appendChild(dateHeading);

      const itemsContainer = document.createElement('div');
      itemsContainer.className = 'items-grid';

      if (!release.items || release.items.length === 0) {
        // Handle releases without structured sub-items (e.g. empty or parse fail)
        const emptyCard = document.createElement('div');
        emptyCard.className = 'item-card';
        emptyCard.innerHTML = `<p class="item-text">Check official release notes page for details.</p>`;
        itemsContainer.appendChild(emptyCard);
      } else {
        release.items.forEach((item, index) => {
          const itemCard = document.createElement('div');
          itemCard.className = 'item-card';
          
          // Color badge classes based on item type
          const typeClass = getItemTypeClass(item.type);
          const typeEmoji = getItemTypeEmoji(item.type);

          itemCard.innerHTML = `
            <div class="card-header">
              <span class="type-badge ${typeClass}">${typeEmoji} ${item.type}</span>
              <button class="tweet-card-btn" aria-label="Tweet this update">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
                <span>Tweet</span>
              </button>
            </div>
            <div class="card-body">
              ${item.html}
            </div>
          `;

          // Handle click event on the Tweet button
          const tweetBtn = itemCard.querySelector('.tweet-card-btn');
          tweetBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            prepareTweet(item.type, item.text, release.date, release.link);
          });

          itemsContainer.appendChild(itemCard);
        });
      }

      dateSection.appendChild(itemsContainer);
      notesContainer.appendChild(dateSection);
    });
  }

  function renderError(message) {
    notesContainer.innerHTML = `
      <div class="error-state">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <h3>Failed to Load Data</h3>
        <p>${message}</p>
        <button onclick="location.reload()" class="btn btn-secondary mt-4">Reload Page</button>
      </div>
    `;
  }

  function getItemTypeClass(type) {
    const t = type.toLowerCase();
    if (t.includes('feature')) return 'badge-feature';
    if (t.includes('changed') || t.includes('update')) return 'badge-changed';
    if (t.includes('deprecated') || t.includes('removed')) return 'badge-deprecated';
    if (t.includes('fixed') || t.includes('bug')) return 'badge-fixed';
    if (t.includes('security')) return 'badge-security';
    return 'badge-default';
  }

  function getItemTypeEmoji(type) {
    const t = type.toLowerCase();
    if (t.includes('feature')) return '🚀';
    if (t.includes('changed') || t.includes('update')) return '🔄';
    if (t.includes('deprecated') || t.includes('removed')) return '⚠️';
    if (t.includes('fixed') || t.includes('bug')) return '🛠️';
    if (t.includes('security')) return '🔒';
    return '📢';
  }

  // 3. Twitter / X Sharing Logic
  function prepareTweet(type, text, date, link) {
    const emoji = getItemTypeEmoji(type);
    
    // Header template
    const header = `📢 BigQuery Update (${date})\n\n`;
    // Footer template (with link and hashtag)
    const footer = `\n\nRead more: ${link}\n#BigQuery #GoogleCloud`;
    
    // Calculate space left for the main description text
    const maxTweetLength = 280;
    const reservedLength = header.length + footer.length + 4; // safety offset
    const availableLength = maxTweetLength - reservedLength;
    
    let descriptionText = `${emoji} [${type}] ${text}`;
    if (descriptionText.length > availableLength) {
      // Truncate description text and append ellipsis
      descriptionText = descriptionText.substring(0, availableLength - 3) + '...';
    }
    
    const tweetText = `${header}${descriptionText}${footer}`;
    
    // Set text in dialog
    tweetTextarea.value = tweetText;
    updateTweetStats(tweetText);
    
    // Open Dialog
    tweetDialog.showModal();
  }

  function updateTweetStats(text) {
    activeTweetText = text;
    
    // Update counter
    const currentLength = text.length;
    charCounter.textContent = `${currentLength} / 280`;
    
    if (currentLength > 280) {
      charCounter.classList.add('error');
      postTweetBtn.disabled = true;
    } else {
      charCounter.classList.remove('error');
      postTweetBtn.disabled = false;
    }
    
    // Update visual preview (replace newlines with breaks)
    previewTextRendered.innerHTML = escapeHtml(text).replace(/\n/g, '<br>');
  }

  function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
  }

  // Handle textarea editing
  tweetTextarea.addEventListener('input', (e) => {
    updateTweetStats(e.target.value);
  });

  // Post Tweet Button click
  postTweetBtn.addEventListener('click', () => {
    if (activeTweetText.length <= 280) {
      const shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(activeTweetText)}`;
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
      tweetDialog.close();
    }
  });

  // 4. Refresh Button Event Listener
  refreshBtn.addEventListener('click', () => {
    fetchReleases(true);
  });

  // Initial load
  fetchReleases(false);
});
