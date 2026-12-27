# The seven chakras

A scrolling website about the seven chakras, from root to crown, in English, Malayalam, Hindi, Tamil and Kannada.

**Live site:** https://anandu-ghosh.github.io/chakras/

## Structure

```
index.html          page markup and SEO tags
css/style.css       styles
js/shaders.js       WebGL shaders (sky, galaxy, lit figure)
js/main.js          loads the data, builds the sections, animates on scroll
data/chakras.json   all text in five languages, chakra colours and image paths
images/             pictures, favicon and link-preview image
```

## Run locally

The page loads `data/chakras.json`, so it needs a web server rather than opening the file directly:

```
python3 -m http.server
```

Then open http://localhost:8000.
