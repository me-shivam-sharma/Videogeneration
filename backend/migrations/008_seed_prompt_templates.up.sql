INSERT INTO prompt_templates (category, name, template_text, tags, is_builtin) VALUES

-- Camera: 10 templates
('camera', 'Wide Establishing Shot',
 'A sweeping wide-angle shot that establishes the scene''s geography and scale, placing subjects within a vast environment to convey context and atmosphere.',
 '{wide, establishing, landscape, environment, context}',
 true),

('camera', 'Close-Up Portrait',
 'An intimate close-up framing the subject''s face to reveal emotion, texture, and character detail, drawing the viewer into a personal connection with the subject.',
 '{close-up, portrait, emotion, detail, intimate}',
 true),

('camera', 'Over-the-Shoulder Shot',
 'A shot positioned behind one character''s shoulder, framing a second character in the foreground to create a sense of dialogue and spatial relationship between subjects.',
 '{over-the-shoulder, dialogue, two-shot, perspective, conversation}',
 true),

('camera', 'Tracking Shot',
 'The camera moves laterally alongside a moving subject at a consistent distance, maintaining the subject in frame while the background flows past in dynamic motion.',
 '{tracking, movement, lateral, follow, dynamic}',
 true),

('camera', 'Dolly Zoom',
 'The camera simultaneously dollies toward or away from the subject while zooming in the opposite direction, creating a disorienting spatial distortion that amplifies psychological tension.',
 '{dolly-zoom, vertigo, psychological, distortion, tension}',
 true),

('camera', 'Aerial Drone Shot',
 'A high-altitude overhead or oblique angle captured by a drone, revealing patterns, scale, and spatial relationships invisible from ground level with a sweeping sense of grandeur.',
 '{aerial, drone, overhead, bird-eye, scale, landscape}',
 true),

('camera', 'POV Shot',
 'The camera adopts the exact first-person perspective of a character, placing the viewer directly inside the action and creating an immersive sense of subjective experience.',
 '{pov, first-person, subjective, immersive, perspective}',
 true),

('camera', 'Dutch Angle',
 'The camera is tilted on its roll axis to produce a canted, off-kilter horizon line that visually communicates unease, danger, or psychological instability.',
 '{dutch-angle, canted, tension, unease, psychological, tilt}',
 true),

('camera', 'Crane Shot',
 'A sweeping vertical or arcing movement executed by a crane arm, rising or descending to reveal or conceal information and impart a god-like sense of observation.',
 '{crane, vertical, sweep, reveal, elevated}',
 true),

('camera', 'Steadicam Walk-and-Talk',
 'A fluid, stabilized handheld shot that follows characters through space as they move and converse, blending the intimacy of handheld with the smoothness of a dolly.',
 '{steadicam, walk-and-talk, fluid, follow, dialogue, movement}',
 true),

-- Lighting: 10 templates
('lighting', 'Golden Hour',
 'Warm, low-angle sunlight from the final hour before sunset bathes the scene in rich amber and orange tones, casting long romantic shadows across soft-edged subjects.',
 '{golden-hour, warm, sunset, amber, romantic, natural}',
 true),

('lighting', 'High-Key',
 'Bright, even, low-contrast illumination eliminates most shadows to create an optimistic, clean, and open visual mood suitable for comedy, lifestyle, and commercial content.',
 '{high-key, bright, even, clean, optimistic, low-contrast}',
 true),

('lighting', 'Low-Key Noir',
 'Predominantly dark tones with a single hard light source carving sharp shadows and pools of deep black, evoking mystery, danger, and moral ambiguity in the noir tradition.',
 '{low-key, noir, shadow, dark, mystery, high-contrast}',
 true),

('lighting', 'Rim Lighting',
 'A backlight positioned behind the subject creates a luminous outline along the edges of the body, separating the subject from the background and lending a cinematic halo effect.',
 '{rim, backlight, edge, separation, cinematic, silhouette}',
 true),

('lighting', 'Chiaroscuro',
 'Dramatic interplay of intense light and deep shadow inspired by Renaissance painting, sculpting three-dimensional form and emotional depth through extreme tonal contrast.',
 '{chiaroscuro, dramatic, contrast, shadow, renaissance, painterly}',
 true),

('lighting', 'Neon Glow',
 'Saturated neon lights in magenta, cyan, or purple cast colorful, diffused glows across wet surfaces and smoke-filled air, creating a stylized cyberpunk or neo-noir atmosphere.',
 '{neon, glow, cyberpunk, saturated, colorful, urban, night}',
 true),

('lighting', 'Natural Window Light',
 'Soft directional light streaming through a large window wraps gently around subjects with a naturalistic quality, creating subtle gradients and a serene, lived-in ambiance.',
 '{natural, window, soft, directional, interior, realistic}',
 true),

('lighting', 'Candlelight',
 'Warm, flickering orange-amber light from a single candle source creates intimate, unstable illumination that dances across faces and surfaces with organic, hypnotic movement.',
 '{candlelight, warm, flicker, intimate, amber, practical}',
 true),

('lighting', 'Moonlight',
 'Cool, blue-silver ambient light mimicking the diffused reflection of the moon casts long pale shadows and bathes the scene in a dreamlike, ethereal nocturnal quality.',
 '{moonlight, cool, blue, nocturnal, ethereal, silver, night}',
 true),

('lighting', 'Studio Three-Point',
 'A classical three-point lighting setup with a key light, fill light, and backlight provides controlled, flattering, and dimensionally sculpted illumination suited for interviews and portraiture.',
 '{three-point, studio, key-light, fill, backlight, controlled, portrait}',
 true),

-- Motion: 8 templates
('motion', 'Slow Motion',
 'Action is captured at a high frame rate and played back at normal speed, dramatically stretching time to reveal intricate physical detail and amplify emotional or kinetic impact.',
 '{slow-motion, high-fps, time-stretch, detail, dramatic}',
 true),

('motion', 'Time-Lapse',
 'Hours or days of real-world change are compressed into seconds by capturing frames at long intervals, transforming the movement of clouds, crowds, or light into fluid, accelerated spectacle.',
 '{time-lapse, compressed, accelerated, clouds, transformation}',
 true),

('motion', 'Static Locked',
 'The camera is fixed firmly on a tripod with no movement whatsoever, placing full visual emphasis on the action occurring within the frame and conveying stability or stasis.',
 '{static, locked, tripod, fixed, stable, still}',
 true),

('motion', 'Handheld Organic',
 'Subtle, natural camera shake from a handheld operator lends documentary realism and emotional immediacy to the image, suggesting authentic, unscripted human presence.',
 '{handheld, organic, documentary, realism, shake, verite}',
 true),

('motion', 'Whip Pan',
 'An extremely rapid lateral camera rotation blurs the image during the pan, used as a dynamic transition between cuts or to convey frantic energy and disorientation.',
 '{whip-pan, fast, transition, blur, energy, dynamic}',
 true),

('motion', 'Rack Focus',
 'A rapid shift in focus between foreground and background elements directs the viewer''s attention and reveals a new point of narrative interest through selective depth of field.',
 '{rack-focus, depth-of-field, selective, focus-pull, attention}',
 true),

('motion', 'Pull Focus',
 'Focus is gradually drawn from a foreground subject to a background element (or vice versa) in a deliberate, controlled manner that links two narrative elements spatially.',
 '{pull-focus, focus, depth-of-field, foreground, background, reveal}',
 true),

('motion', 'Parallax',
 'The camera moves laterally or vertically while subjects at different depths shift at different rates, creating a layered sense of three-dimensional depth and spatial richness.',
 '{parallax, depth, layered, movement, 3d, spatial}',
 true),

-- Genre: 2 templates
('genre', 'Film Noir',
 'Hard-boiled shadow play with venetian-blind patterns, cigarette smoke, femmes fatales, and morally compromised protagonists rendered in high-contrast black-and-white or desaturated tones.',
 '{film-noir, shadow, black-and-white, detective, moody, classic}',
 true),

('genre', 'Documentary',
 'Observational, naturalistic filmmaking using available light, handheld camera, and candid performances to convey the unvarnished authenticity of real events and real people.',
 '{documentary, naturalistic, observational, handheld, authentic, verite}',
 true);
