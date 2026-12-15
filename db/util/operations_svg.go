package util

import (
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"strings"
)

// ValidateOperationsSVG admits standalone vector artwork, never active or remote content.
// SVG is served as a protected image with a sandbox CSP, not inserted as HTML.
func ValidateOperationsSVG(data []byte) error {
	allowed := map[string]bool{"svg": true, "g": true, "defs": true, "path": true, "rect": true, "circle": true, "ellipse": true, "line": true, "polyline": true, "polygon": true, "text": true, "tspan": true, "title": true, "desc": true, "linearGradient": true, "radialGradient": true, "stop": true, "clipPath": true, "mask": true, "use": true, "symbol": true, "marker": true}
	attrs := map[string]bool{}
	for _, k := range strings.Fields("id x y x1 x2 y1 y2 cx cy r rx ry width height viewBox preserveAspectRatio d points fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity transform font-size font-family font-weight text-anchor dominant-baseline dx dy offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod fx fy fr clip-path clip-rule mask maskUnits marker-start marker-mid marker-end markerWidth markerHeight markerUnits orient refX refY href version") {
		attrs[k] = true
	}
	decoder := xml.NewDecoder(bytes.NewReader(data))
	depth := 0
	root := false
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return errors.New("invalid SVG")
		}
		switch t := token.(type) {
		case xml.StartElement:
			if !allowed[t.Name.Local] || (t.Name.Space != "" && t.Name.Space != "http://www.w3.org/2000/svg") {
				return errors.New("unsupported SVG element")
			}
			if depth == 0 {
				if root || t.Name.Local != "svg" {
					return errors.New("invalid SVG root")
				}
				root = true
			}
			depth++
			for _, a := range t.Attr {
				if a.Name.Space == "xmlns" || (a.Name.Space == "" && a.Name.Local == "xmlns") {
					continue
				}
				if !attrs[a.Name.Local] || (a.Name.Space != "" && a.Name.Space != "http://www.w3.org/1999/xlink") {
					return errors.New("unsupported SVG attribute")
				}
				v := strings.TrimSpace(a.Value)
				lower := strings.ToLower(v)
				if strings.Contains(v, "\\") || strings.Contains(lower, "javascript:") || strings.Contains(lower, "data:") || strings.Contains(lower, "http:") || strings.Contains(lower, "https:") || strings.Contains(lower, "//") || strings.Contains(lower, "@import") {
					return errors.New("external SVG reference")
				}
				if a.Name.Local == "href" && !strings.HasPrefix(v, "#") {
					return errors.New("external SVG href")
				}
				if strings.Contains(lower, "url(") && (!strings.HasPrefix(lower, "url(#") || !strings.HasSuffix(lower, ")") || strings.Count(lower, "url(") != 1) {
					return errors.New("unsafe SVG paint reference")
				}
			}
		case xml.CharData:
			if depth == 0 && strings.TrimSpace(string(t)) != "" {
				return errors.New("text outside SVG root")
			}
		case xml.EndElement:
			depth--
		case xml.Directive:
			return errors.New("SVG directives forbidden")
		case xml.ProcInst:
			if t.Target != "xml" {
				return errors.New("SVG processing instruction forbidden")
			}
		}
	}
	if !root || depth != 0 {
		return errors.New("empty SVG")
	}
	return nil
}
