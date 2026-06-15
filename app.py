import time
import requests
import feedparser
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache structure
feed_cache = {
    "data": None,
    "last_fetched": 0,
    "expiry": 900  # 15 minutes cache
}

def parse_entry_content(content_html):
    """
    Parses the entry HTML content and splits it into individual update items.
    Groups contents under each <h3> heading.
    """
    if not content_html:
        return []
        
    soup = BeautifulSoup(content_html, "html.parser")
    items = []
    
    current_type = "Update"
    current_parts = []
    
    for child in soup.contents:
        # Check if the child is an <h3> tag (representing update type)
        if child.name == 'h3':
            # Save the previous item before moving to next header
            if current_parts:
                item_html = "".join(str(c) for c in current_parts).strip()
                # Use a secondary soup parser to get clean text
                item_text = BeautifulSoup(item_html, "html.parser").get_text(separator=" ").strip()
                if item_text:
                    items.append({
                        "type": current_type,
                        "text": item_text,
                        "html": item_html
                    })
                current_parts = []
            current_type = child.get_text().strip()
        else:
            # Append sibling content (like <p>, <ul>, etc.)
            current_parts.append(child)
            
    # Don't forget the last item
    if current_parts:
        item_html = "".join(str(c) for c in current_parts).strip()
        item_text = BeautifulSoup(item_html, "html.parser").get_text(separator=" ").strip()
        if item_text:
            items.append({
                "type": current_type,
                "text": item_text,
                "html": item_html
            })
            
    # Fallback: if no <h3> tags were found, return the whole content as one item
    if not items and soup.get_text().strip():
        items.append({
            "type": "Update",
            "text": soup.get_text(separator=" ").strip(),
            "html": content_html
        })
        
    return items

def fetch_and_parse_feed():
    """
    Fetches the feed from the Google Cloud BigQuery RSS/Atom source
    and parses it into a clean structured JSON format.
    """
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        # Parse using feedparser
        feed = feedparser.parse(response.content)
        
        releases = []
        for entry in feed.entries:
            # Extract link
            link = entry.link if hasattr(entry, 'link') else ""
            
            # Extract content HTML
            content_html = ""
            if hasattr(entry, 'content'):
                content_html = entry.content[0].value
            elif hasattr(entry, 'summary'):
                content_html = entry.summary
                
            # Parse individual items in the content HTML
            items = parse_entry_content(content_html)
            
            releases.append({
                "id": entry.id if hasattr(entry, 'id') else link,
                "date": entry.title if hasattr(entry, 'title') else "Unknown Date",
                "updated": entry.updated if hasattr(entry, 'updated') else "",
                "link": link,
                "items": items
            })
            
        return {
            "status": "success",
            "title": feed.feed.title if hasattr(feed.feed, 'title') else "BigQuery Release Notes",
            "updated": feed.feed.updated if hasattr(feed.feed, 'updated') else "",
            "releases": releases
        }
    except Exception as e:
        return {
            "status": "error",
            "message": str(e)
        }

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/releases")
def get_releases():
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    current_time = time.time()
    
    # Check if cache is valid and we're not forcing refresh
    if (not force_refresh and 
        feed_cache["data"] is not None and 
        (current_time - feed_cache["last_fetched"]) < feed_cache["expiry"]):
        
        # Return cached data with a cached header
        resp = jsonify(feed_cache["data"])
        resp.headers["X-From-Cache"] = "true"
        return resp
        
    # Fetch fresh data
    fresh_data = fetch_and_parse_feed()
    
    if fresh_data["status"] == "success":
        feed_cache["data"] = fresh_data
        feed_cache["last_fetched"] = current_time
        resp = jsonify(fresh_data)
        resp.headers["X-From-Cache"] = "false"
        return resp
    else:
        # If fetch fails but we have cached data, return the cached data with an error warning
        if feed_cache["data"] is not None:
            data = dict(feed_cache["data"])
            data["warning"] = f"Failed to refresh. Showing cached data from {time.ctime(feed_cache['last_fetched'])}. Error: {fresh_data['message']}"
            resp = jsonify(data)
            resp.headers["X-From-Cache"] = "true"
            return resp
        else:
            return jsonify(fresh_data), 500

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
