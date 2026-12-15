package util

import "testing"

func TestValidateOperationsSVG(t *testing.T) {
	valid := []string{
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>路线</title><path d="M0 0 L100 100" stroke="black" fill="none"/></svg>`,
		`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><path id="p" d="M0 0"/></defs><rect fill="url(#g)"/><use href="#p"/></svg>`,
	}
	for _, s := range valid {
		if err := ValidateOperationsSVG([]byte(s)); err != nil {
			t.Errorf("safe SVG rejected: %v", err)
		}
	}
	invalid := []string{
		`<svg onload="alert(1)"/>`, `<svg><script>alert(1)</script></svg>`,
		`<svg><foreignObject><p>unsafe</p></foreignObject></svg>`,
		`<svg><image href="https://example.com/private"/></svg>`,
		`<svg><use href="data:image/svg+xml,unsafe"/></svg>`,
		`<svg><use href="//example.com/image"/></svg>`,
		`<svg><rect fill="url(https://example.com/x)"/></svg>`,
		`<svg><rect style="fill:red"/></svg>`,
		`<svg><rect fill="u\72l(\68ttps\3a\2f\2f example.com)"/></svg>`,
		`<svg/>unexpected text`,
		`<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>`,
		`<?xml-stylesheet href="https://example.com/a.css"?><svg/>`,
		`<svg xmlns="http://example.com/fake"/>`, `<svg/><svg/>`,
		`<svg><animate attributeName="href" to="https://example.com"/></svg>`,
		`<svg><a href="javascript:alert(1)">link</a></svg>`,
	}
	for _, s := range invalid {
		if err := ValidateOperationsSVG([]byte(s)); err == nil {
			t.Errorf("unsafe SVG accepted: %s", s)
		}
	}
}
