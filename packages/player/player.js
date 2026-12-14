// runtime/annotation-paint.js
const DEFAULT_SPOTLIGHT_COLOR = "#000000";
const DEFAULT_SPOTLIGHT_RADIUS = .012;
const DEFAULT_CAMERA_PADDING = .04;
const DEFAULT_CAMERA_MAX_SCALE = 8;
const DEFAULT_LASER_COLOR = "#ff2d2d";
const DEFAULT_LASER_OPACITY = .95;
const DEFAULT_LASER_RADIUS = .008;
const DEFAULT_LASER_GLOW = .024;
const DEFAULT_LASER_TRAIL_MS = 240;
const DEFAULT_ARROW_COLOR = "#ff2d2d";
const DEFAULT_ARROW_OPACITY = .95;
const DEFAULT_ARROW_WIDTH = .006;
const DEFAULT_ARROW_HEAD_SIZE = .024;
function targetKey(target) {
	switch (target.type) {
		case "slide": return "slide";
		case "region": return `region:${target.x},${target.y},${target.width},${target.height}`;
		case "element": return `element:${target.selector}`;
		case "role": return `role:${target.role}:${target.name ?? ""}:${target.exact ? "1" : "0"}#${target.occurrence ?? 1}`;
		case "shape": return `shape:${target.id}`;
		case "text": {
			const scope = target.container ? target.container.type === "element" ? `element:${target.container.selector}` : `shape:${target.container.id}` : "slide";
			const occ = target.occurrence ?? 1;
			const slice = target.slice ? `@${target.slice.start}:${target.slice.end}` : "";
			return `text:${scope}#${occ}:${JSON.stringify(target.text)}${slice}`;
		}
	}
}
function annotationTargets(annotation) {
	switch (annotation.effect) {
		case "highlight":
		case "underline":
		case "spotlight": return [annotation.target];
		case "stamp": return [annotation.target.type === "point" ? { type: "slide" } : annotation.target];
		case "laser": {
			const seen = /* @__PURE__ */ new Set();
			const targets = [];
			const push = (t) => {
				const key = targetKey(t);
				if (!seen.has(key)) {
					seen.add(key);
					targets.push(t);
				}
			};
			push({ type: "slide" });
			for (const point of annotation.target.points) if ("target" in point) push(point.target);
			return targets;
		}
		case "arrow": {
			const seen = /* @__PURE__ */ new Set();
			const targets = [];
			const push = (t) => {
				const key = targetKey(t);
				if (!seen.has(key)) {
					seen.add(key);
					targets.push(t);
				}
			};
			push({ type: "slide" });
			if ("target" in annotation.target.from) push(annotation.target.from.target);
			if ("target" in annotation.target.to) push(annotation.target.to.target);
			return targets;
		}
	}
}
function geometryRequests(schedule) {
	const cameras = schedule.camera ?? [];
	const buckets = /* @__PURE__ */ new Map();
	const push = (request) => {
		const bucketKey = `${request.scene}\0${request.slide}\0${request.visit}\0${request.click}\0${request.key}`;
		const list = buckets.get(bucketKey) ?? [];
		list.push(request);
		buckets.set(bucketKey, list);
	};
	for (const annotation of schedule.annotations) {
		const allowRotated = annotation.effect !== "highlight" && annotation.effect !== "underline";
		const allowOffscreen = cameras.some((cam) => cam.scene === annotation.scene && cam.visit === annotation.visit && cam.start_ms < annotation.end_ms && cam.end_ms > annotation.start_ms);
		for (const target of annotationTargets(annotation)) push({
			key: targetKey(target),
			target,
			scene: annotation.scene,
			slide: annotation.slide,
			visit: annotation.visit,
			click: annotation.click,
			start_ms: annotation.start_ms,
			end_ms: annotation.end_ms,
			annotations: [annotation.id],
			...allowOffscreen ? { allow_offscreen: true } : {},
			...allowRotated ? { allow_rotated: true } : {}
		});
	}
	for (const cam of cameras) push({
		key: targetKey(cam.target),
		target: cam.target,
		scene: cam.scene,
		slide: cam.slide,
		visit: cam.visit,
		click: cam.click,
		start_ms: cam.start_ms,
		end_ms: cam.end_ms,
		annotations: [cam.id],
		allow_offscreen: true,
		allow_rotated: true
	});
	const merged = [];
	for (const list of buckets.values()) {
		list.sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
		for (const item of list) {
			const current = merged.at(-1);
			if (current && current.scene === item.scene && current.slide === item.slide && current.visit === item.visit && current.click === item.click && current.key === item.key && item.start_ms <= current.end_ms) {
				current.end_ms = Math.max(current.end_ms, item.end_ms);
				if (item.allow_offscreen) current.allow_offscreen = true;
				if (!item.allow_rotated) delete current.allow_rotated;
				for (const id of item.annotations) if (!current.annotations.includes(id)) current.annotations.push(id);
			} else merged.push({
				...item,
				annotations: [...item.annotations]
			});
		}
	}
	return merged.sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms || a.key.localeCompare(b.key));
}
function findTargetGeometry(observations, annotation, target) {
	const key = targetKey(target);
	const matches = observations.filter((item) => item.key === key && item.scene === annotation.scene && item.slide === annotation.slide && item.visit === annotation.visit && item.click === annotation.click && item.start_ms <= annotation.start_ms && item.end_ms >= annotation.end_ms);
	return matches.length === 1 ? matches[0] : void 0;
}
const TEXT_MARKER_MAX_PAD_X_HEIGHT_RATIO = .07;
function highlightPaint(annotation, { content, fragments, viewport, target: geometryTarget }, options) {
	const padding = annotation.appearance.padding;
	const border = annotation.appearance.bottom_border;
	const blend = annotation.appearance.blend ?? "source-over";
	const isTextTarget = (annotation.target?.type ?? geometryTarget?.type) === "text";
	const painted = fragments.map((bounds) => {
		const requestedPadXPx = padding.x * content.width;
		const fragmentHeightPx = bounds.height * content.height;
		const padXPx = isTextTarget ? Math.min(requestedPadXPx, Math.max(0, fragmentHeightPx * TEXT_MARKER_MAX_PAD_X_HEIGHT_RATIO)) : requestedPadXPx;
		const padYPx = padding.y * content.height;
		const rawX = Math.floor(content.x + bounds.x * content.width - padXPx);
		const rawY = Math.floor(content.y + bounds.y * content.height - padYPx);
		const rawRight = Math.ceil(content.x + (bounds.x + bounds.width) * content.width + padXPx);
		const rawBottom = Math.ceil(content.y + (bounds.y + bounds.height) * content.height + padYPx);
		const x = options?.allowOffscreen ? rawX : Math.max(0, content.x, rawX);
		const y = options?.allowOffscreen ? rawY : Math.max(0, content.y, rawY);
		const right = options?.allowOffscreen ? rawRight : Math.min(viewport.width, content.x + content.width, rawRight);
		const bottom = options?.allowOffscreen ? rawBottom : Math.min(viewport.height, content.y + content.height, rawBottom);
		const borderHeight = border ? options?.allowOffscreen ? Math.max(0, border.height * content.height) : Math.max(0, Math.min(border.height * content.height, content.y + content.height - bottom, viewport.height - bottom)) : 0;
		const bottom_border = border ? {
			rectangle: {
				x,
				y: bottom,
				width: right - x,
				height: borderHeight
			},
			color: border.color,
			opacity: border.opacity,
			blend: "source-over"
		} : void 0;
		return {
			fill: {
				rectangle: {
					x,
					y,
					width: right - x,
					height: bottom - y
				},
				color: annotation.appearance.color,
				opacity: annotation.appearance.opacity,
				blend
			},
			...bottom_border ? { bottom_border } : {}
		};
	});
	return {
		effect: "highlight",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		fragments: painted
	};
}
function underlinePaint(annotation, { content, fragments, viewport, target: geometryTarget }, options) {
	const { appearance, motion } = annotation;
	const paddingX = appearance.padding_x ?? 0;
	const offset = appearance.offset ?? 0;
	const blend = appearance.blend ?? "source-over";
	const style = appearance.style ?? "solid";
	const isTextTarget = (annotation.target?.type ?? geometryTarget?.type) === "text";
	const clipLeft = Math.max(0, content.x);
	const clipTop = Math.max(0, content.y);
	const clipRight = Math.min(viewport.width, content.x + content.width);
	const clipBottom = Math.min(viewport.height, content.y + content.height);
	const painted = fragments.map((bounds) => {
		const requestedPadXPx = paddingX * content.width;
		const fragmentHeightPx = bounds.height * content.height;
		const padXPx = isTextTarget ? Math.min(requestedPadXPx, Math.max(0, fragmentHeightPx * TEXT_MARKER_MAX_PAD_X_HEIGHT_RATIO)) : requestedPadXPx;
		const rawLeft = content.x + bounds.x * content.width - padXPx;
		const rawRight = content.x + (bounds.x + bounds.width) * content.width + padXPx;
		const rawTop = content.y + (bounds.y + bounds.height + offset) * content.height;
		const rawBottom = rawTop + appearance.width * content.height;
		if (!options?.allowOffscreen && (rawRight <= clipLeft || rawLeft >= clipRight || rawBottom <= clipTop || rawTop >= clipBottom)) return {
			rectangle: {
				x: clipLeft,
				y: clipTop,
				width: 0,
				height: 0
			},
			color: appearance.color,
			opacity: appearance.opacity,
			blend,
			style
		};
		const x = options?.allowOffscreen ? Math.round(rawLeft) : Math.max(clipLeft, Math.round(rawLeft));
		const right = options?.allowOffscreen ? Math.max(x + 1, Math.round(rawRight)) : Math.min(clipRight, Math.max(x + 1, Math.round(rawRight)));
		const strokeHeight = Math.max(1, Math.round(appearance.width * content.height));
		const unclippedY = Math.round(rawTop);
		const y = options?.allowOffscreen ? unclippedY : Math.max(clipTop, unclippedY);
		const bottom = options?.allowOffscreen ? unclippedY + strokeHeight : Math.min(clipBottom, unclippedY + strokeHeight);
		return {
			rectangle: {
				x,
				y,
				width: Math.max(0, right - x),
				height: Math.max(0, bottom - y)
			},
			color: appearance.color,
			opacity: appearance.opacity,
			blend,
			style
		};
	});
	return {
		effect: "underline",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		in_ms: motion?.in_ms ?? 0,
		out_ms: motion?.out_ms ?? 0,
		fragments: painted
	};
}
function spotlightPaint(annotation, { content, fragments, viewport }) {
	const { appearance, motion } = annotation;
	const paddingX = appearance.padding?.x ?? 0;
	const paddingY = appearance.padding?.y ?? 0;
	const clipLeft = Math.max(0, content.x);
	const clipTop = Math.max(0, content.y);
	const clipRight = Math.min(viewport.width, content.x + content.width);
	const clipBottom = Math.min(viewport.height, content.y + content.height);
	const slide_bounds = {
		x: clipLeft,
		y: clipTop,
		width: Math.max(0, clipRight - clipLeft),
		height: Math.max(0, clipBottom - clipTop)
	};
	const softness_px = Math.max(0, Math.round((appearance.softness ?? 0) * content.height));
	const shape = appearance.shape ?? "rounded-rect";
	const rawRadius = shape === "rounded-rect" ? (("radius" in appearance ? appearance.radius : void 0) ?? DEFAULT_SPOTLIGHT_RADIUS) * content.height : 0;
	const apertures = fragments.map((bounds) => {
		const x = Math.floor(content.x + (bounds.x - paddingX) * content.width);
		const y = Math.floor(content.y + (bounds.y - paddingY) * content.height);
		const right = Math.ceil(content.x + (bounds.x + bounds.width + paddingX) * content.width);
		const bottom = Math.ceil(content.y + (bounds.y + bounds.height + paddingY) * content.height);
		const width = Math.max(0, right - x);
		const height = Math.max(0, bottom - y);
		if (shape === "ellipse") return {
			shape: "ellipse",
			cx: x + width / 2,
			cy: y + height / 2,
			rx: width / 2,
			ry: height / 2
		};
		return {
			shape: "rounded-rect",
			x,
			y,
			width,
			height,
			radius: Math.max(0, Math.min(width / 2, height / 2, Math.round(rawRadius)))
		};
	});
	return {
		effect: "spotlight",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		in_ms: motion?.in_ms ?? 0,
		out_ms: motion?.out_ms ?? 0,
		color: (appearance.color ?? DEFAULT_SPOTLIGHT_COLOR).toLowerCase(),
		opacity: appearance.opacity,
		softness_px,
		slide_bounds,
		apertures
	};
}
function cameraTargetSource(camera, { content, fragments, viewport }, options) {
	const clipLeft = Math.max(0, content.x);
	const clipTop = Math.max(0, content.y);
	const clipRight = Math.min(viewport.width, content.x + content.width);
	const clipBottom = Math.min(viewport.height, content.y + content.height);
	const slide_bounds = {
		x: clipLeft,
		y: clipTop,
		width: Math.max(0, clipRight - clipLeft),
		height: Math.max(0, clipBottom - clipTop)
	};
	if (camera.target.type === "slide" || fragments.length === 0) return {
		slide_bounds,
		source: { ...slide_bounds }
	};
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const fragment of fragments) {
		if (fragment.x < minX) minX = fragment.x;
		if (fragment.y < minY) minY = fragment.y;
		if (fragment.x + fragment.width > maxX) maxX = fragment.x + fragment.width;
		if (fragment.y + fragment.height > maxY) maxY = fragment.y + fragment.height;
	}
	const padX = camera.padding?.x ?? DEFAULT_CAMERA_PADDING;
	const padY = camera.padding?.y ?? DEFAULT_CAMERA_PADDING;
	const isOversized = !options?.clampToSlide && (minX < -.001 || minY < -.001 || maxX > 1.001 || maxY > 1.001);
	const rawW = (maxX - minX + 2 * padX) * slide_bounds.width;
	const rawH = (maxY - minY + 2 * padY) * slide_bounds.height;
	const paddedW = isOversized ? rawW : Math.min(slide_bounds.width, rawW);
	const paddedH = isOversized ? rawH : Math.min(slide_bounds.height, rawH);
	const fit = camera.fit ?? "contain";
	const fitScale = paddedW > 0 && paddedH > 0 ? fit === "cover" ? Math.max(slide_bounds.width / paddedW, slide_bounds.height / paddedH) : Math.min(slide_bounds.width / paddedW, slide_bounds.height / paddedH) : 1;
	const maxScale = camera.max_scale ?? DEFAULT_CAMERA_MAX_SCALE;
	const rawScale = camera.scale !== void 0 ? Math.min(camera.max_scale ?? camera.scale, camera.scale) : Math.min(maxScale, fitScale);
	const floorScale = options?.clampToSlide || !isOversized && camera.scale === void 0 ? 1 : 0;
	const target_scale = rawScale > floorScale ? rawScale : floorScale > 0 ? floorScale : 1;
	const sw = slide_bounds.width / target_scale;
	const sh = slide_bounds.height / target_scale;
	const centerX = slide_bounds.x + (minX + maxX) / 2 * slide_bounds.width;
	const centerY = slide_bounds.y + (minY + maxY) / 2 * slide_bounds.height;
	const clamp = Boolean(options?.clampToSlide) || !isOversized && target_scale >= 1;
	return {
		slide_bounds,
		source: {
			x: clamp ? Math.max(slide_bounds.x, Math.min(slide_bounds.x + slide_bounds.width - sw, centerX - sw / 2)) : centerX - sw / 2,
			y: clamp ? Math.max(slide_bounds.y, Math.min(slide_bounds.y + slide_bounds.height - sh, centerY - sh / 2)) : centerY - sh / 2,
			width: sw,
			height: sh
		}
	};
}
function cameraPaint(camera, geometry, options) {
	const { slide_bounds, source: to_source } = cameraTargetSource(camera, geometry, { clampToSlide: options?.clampToSlide });
	const from_source = options?.fromSource ? { ...options.fromSource } : { ...slide_bounds };
	return {
		effect: "camera",
		start_ms: camera.start_ms,
		transition_ms: camera.transition_ms,
		end_ms: camera.end_ms,
		easing: camera.easing ?? "ease-in-out",
		slide_bounds,
		from_source,
		to_source,
		...options?.capturedInBrowser ? { captured_in_browser: true } : {}
	};
}
function cameraEffects(cameras, observations, options) {
	const ordered = [...cameras].sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
	const prevByVisit = /* @__PURE__ */ new Map();
	const effects = [];
	for (let i = 0; i < ordered.length; i++) {
		const cam = ordered[i];
		const geometry = findTargetGeometry(observations, cam, cam.target);
		if (!geometry) continue;
		const visitKey = `${cam.scene}\0${cam.visit}`;
		const nextInVisit = ordered.slice(i + 1).find((other) => other.scene === cam.scene && other.visit === cam.visit);
		const holdEnd = nextInVisit && nextInVisit.start_ms > cam.end_ms ? nextInVisit.start_ms : cam.end_ms;
		const effect = cameraPaint({
			...cam,
			end_ms: holdEnd
		}, geometry, {
			fromSource: prevByVisit.get(visitKey),
			capturedInBrowser: options?.capturedInBrowser,
			clampToSlide: options?.clampToSlide
		});
		prevByVisit.set(visitKey, effect.to_source);
		effects.push(effect);
	}
	return effects;
}
function cameraProgress(effect, timeMs) {
	if (timeMs < effect.start_ms || timeMs >= effect.end_ms) return 0;
	const raw = effect.transition_ms > 0 ? Math.max(0, Math.min(1, (timeMs - effect.start_ms) / effect.transition_ms)) : 1;
	if (effect.easing === "linear") return raw;
	return raw * raw * (3 - 2 * raw);
}
function isIdentityView(content, source) {
	return Math.abs(source.x - content.x) < .25 && Math.abs(source.y - content.y) < .25 && Math.abs(source.width - content.width) < .25 && Math.abs(source.height - content.height) < .25;
}
function evaluateViewTransform(effect, timeMs) {
	if (timeMs < effect.start_ms || timeMs >= effect.end_ms) return void 0;
	const sb = effect.slide_bounds;
	if (!(sb.width > 0 && sb.height > 0)) return void 0;
	const progress = cameraProgress(effect, timeMs);
	const from = effect.from_source;
	const to = effect.to_source;
	const width = from.width + (to.width - from.width) * progress;
	const height = from.height + (to.height - from.height) * progress;
	if (!(width > 0 && height > 0)) return void 0;
	const source = {
		x: from.x + (to.x - from.x) * progress,
		y: from.y + (to.y - from.y) * progress,
		width,
		height
	};
	if (isIdentityView(sb, source)) return void 0;
	return {
		content: sb,
		source,
		scale: sb.width / source.width,
		progress,
		...effect.captured_in_browser ? { captured_in_browser: true } : {}
	};
}
function activeViewTransform(effects, timeMs) {
	for (const effect of effects) {
		if (effect.effect !== "camera") continue;
		const view = evaluateViewTransform(effect, timeMs);
		if (view) return view;
	}
}
function anchorPoint(fragments, anchor, sb) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const f of fragments) {
		if (f.x < minX) minX = f.x;
		if (f.y < minY) minY = f.y;
		if (f.x + f.width > maxX) maxX = f.x + f.width;
		if (f.y + f.height > maxY) maxY = f.y + f.height;
	}
	const nx = anchor.includes("left") ? minX : anchor.includes("right") ? maxX : (minX + maxX) / 2;
	const ny = anchor.includes("top") ? minY : anchor.includes("bottom") ? maxY : (minY + maxY) / 2;
	return {
		x: sb.x + nx * sb.width,
		y: sb.y + ny * sb.height
	};
}
function catmullRomPoint(p0, p1, p2, p3, t) {
	const t2 = t * t;
	const t3 = t2 * t;
	return {
		x: .5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
		y: .5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
	};
}
function laserPaint(annotation, slideGeometry, resolveTarget, options) {
	const { appearance, motion } = annotation;
	const { content, viewport } = slideGeometry;
	const clipLeft = Math.max(0, content.x);
	const clipTop = Math.max(0, content.y);
	const clipRight = Math.min(viewport.width, content.x + content.width);
	const clipBottom = Math.min(viewport.height, content.y + content.height);
	const slide_bounds = {
		x: clipLeft,
		y: clipTop,
		width: Math.max(0, clipRight - clipLeft),
		height: Math.max(0, clipBottom - clipTop)
	};
	const waypoints = annotation.target.points.map((point) => {
		const dwell_ms = point.dwell_ms ?? 0;
		if ("target" in point) {
			const fragments = resolveTarget(point.target);
			if (!fragments || fragments.length === 0) throw new Error(`Missing geometry for laser waypoint target ${targetKey(point.target)}`);
			const pt = anchorPoint(fragments, point.anchor ?? "center", slide_bounds);
			return {
				x: pt.x,
				y: pt.y,
				dwell_ms
			};
		}
		return {
			x: Math.max(slide_bounds.x, Math.min(slide_bounds.x + slide_bounds.width, slide_bounds.x + point.x * slide_bounds.width)),
			y: Math.max(slide_bounds.y, Math.min(slide_bounds.y + slide_bounds.height, slide_bounds.y + point.y * slide_bounds.height)),
			dwell_ms
		};
	});
	const interpolation = appearance?.interpolation ?? "smooth";
	const rawSegments = [];
	for (let i = 0; i < waypoints.length - 1; i++) {
		const p1 = waypoints[i];
		const p2 = waypoints[i + 1];
		const samples = [];
		if (interpolation === "smooth" && waypoints.length >= 3) {
			const p0 = waypoints[Math.max(0, i - 1)];
			const p3 = waypoints[Math.min(waypoints.length - 1, i + 2)];
			const steps = 24;
			for (let s = 0; s <= steps; s++) {
				const pt = catmullRomPoint(p0, p1, p2, p3, s / steps);
				samples.push(options?.allowOffscreen ? pt : {
					x: Math.max(slide_bounds.x, Math.min(slide_bounds.x + slide_bounds.width, pt.x)),
					y: Math.max(slide_bounds.y, Math.min(slide_bounds.y + slide_bounds.height, pt.y))
				});
			}
		} else samples.push({
			x: p1.x,
			y: p1.y
		}, {
			x: p2.x,
			y: p2.y
		});
		const cumulative = [0];
		let length = 0;
		for (let s = 1; s < samples.length; s++) {
			length += Math.hypot(samples[s].x - samples[s - 1].x, samples[s].y - samples[s - 1].y);
			cumulative.push(length);
		}
		rawSegments.push({
			samples,
			cumulative,
			length
		});
	}
	const total_length = rawSegments.reduce((sum, seg) => sum + seg.length, 0);
	const totalDwell = waypoints.reduce((sum, wp) => sum + wp.dwell_ms, 0);
	const durationMs = Math.max(0, annotation.end_ms - annotation.start_ms);
	const travelMs = Math.max(0, durationMs - totalDwell);
	const segments = [];
	let cursor = annotation.start_ms;
	for (let i = 0; i < rawSegments.length; i++) {
		cursor += waypoints[i].dwell_ms;
		const segDur = total_length > 1e-6 ? travelMs * (rawSegments[i].length / total_length) : rawSegments.length > 0 ? travelMs / rawSegments.length : 0;
		segments.push({
			start_ms: cursor,
			end_ms: cursor + segDur,
			...rawSegments[i]
		});
		cursor += segDur;
	}
	const radius_px = Math.max(1, (appearance?.radius ?? DEFAULT_LASER_RADIUS) * slide_bounds.height);
	const glow_px = Math.max(0, (appearance?.glow ?? DEFAULT_LASER_GLOW) * slide_bounds.height);
	return {
		effect: "laser",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		in_ms: motion?.in_ms ?? 0,
		out_ms: motion?.out_ms ?? 0,
		color: (appearance?.color ?? DEFAULT_LASER_COLOR).toLowerCase(),
		opacity: appearance?.opacity ?? DEFAULT_LASER_OPACITY,
		radius_px,
		glow_px,
		trail_ms: appearance?.trail_ms ?? DEFAULT_LASER_TRAIL_MS,
		interpolation,
		slide_bounds,
		waypoints,
		segments,
		total_length,
		...options?.allowOffscreen ? { allow_offscreen: true } : {}
	};
}
function laserVisible(effect) {
	return effect.slide_bounds.width > 0 && effect.slide_bounds.height > 0 && effect.waypoints.length > 0 && effect.radius_px > 0;
}
function laserFadeFraction(effect, timeMs) {
	const fadeIn = effect.in_ms > 0 ? (timeMs - effect.start_ms) / effect.in_ms : 1;
	const fadeOut = effect.out_ms > 0 ? (effect.end_ms - timeMs) / effect.out_ms : 1;
	return Math.max(0, Math.min(1, fadeIn, fadeOut));
}
function evaluateLaserPosition(effect, timeMs) {
	if (effect.waypoints.length === 1 || effect.segments.length === 0) return {
		x: effect.waypoints[0].x,
		y: effect.waypoints[0].y
	};
	const clamped = Math.max(effect.start_ms, Math.min(effect.end_ms, timeMs));
	for (let i = 0; i < effect.segments.length; i++) {
		const seg = effect.segments[i];
		if (clamped <= seg.start_ms) return {
			x: effect.waypoints[i].x,
			y: effect.waypoints[i].y
		};
		if (clamped < seg.end_ms && seg.end_ms > seg.start_ms) {
			const frac = (clamped - seg.start_ms) / (seg.end_ms - seg.start_ms);
			if (seg.length <= 1e-6) return {
				x: seg.samples[0].x,
				y: seg.samples[0].y
			};
			const targetDist = frac * seg.length;
			let lo = 0;
			let hi = seg.cumulative.length - 1;
			while (lo + 1 < hi) {
				const mid = lo + hi >> 1;
				if (seg.cumulative[mid] <= targetDist) lo = mid;
				else hi = mid;
			}
			const d0 = seg.cumulative[lo];
			const d1 = seg.cumulative[hi];
			const alpha = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;
			return {
				x: seg.samples[lo].x + (seg.samples[hi].x - seg.samples[lo].x) * alpha,
				y: seg.samples[lo].y + (seg.samples[hi].y - seg.samples[lo].y) * alpha
			};
		}
	}
	const last = effect.waypoints[effect.waypoints.length - 1];
	return {
		x: last.x,
		y: last.y
	};
}
function evaluateLaserTrail(effect, timeMs) {
	if (effect.trail_ms <= 0 || effect.total_length <= 1e-6) return [];
	const startT = Math.max(effect.start_ms, timeMs - effect.trail_ms);
	const span = timeMs - startT;
	if (span <= .001) return [];
	const steps = Math.min(28, Math.max(4, Math.ceil(span / 12)));
	const points = [];
	for (let i = 0; i < steps; i++) {
		const w = (i + 1) / (steps + 1);
		const pt = evaluateLaserPosition(effect, startT + span * w);
		points.push({
			x: pt.x,
			y: pt.y,
			weight: w
		});
	}
	return points;
}
function stampFontCss(font, sizePx) {
	const px = Number(sizePx.toFixed(2));
	if (font === "mono") return `700 ${px}px "SlideVideoMono"`;
	if (font === "serif") return `italic 400 ${px}px "SlideVideoSerif"`;
	return `700 ${px}px "SlideVideoSans"`;
}
function wrapStampText(text, fontCss, maxTextWidth, overflow, measureText) {
	const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
	const lines = [];
	let overflowError;
	let clipped = false;
	if (maxTextWidth !== void 0 && maxTextWidth <= 1) {
		if (overflow === "error") return {
			lines: paragraphs,
			maxLineWidth: 0,
			overflowError: "Stamp max_width leaves no room for text after padding and symbol",
			clipped: false
		};
		clipped = true;
	}
	for (const paragraph of paragraphs) {
		if (maxTextWidth === void 0 || maxTextWidth <= 1) {
			lines.push(paragraph);
			continue;
		}
		const words = paragraph.trim().length > 0 ? paragraph.trim().split(/\s+/) : [""];
		let current = "";
		for (const word of words) {
			const candidate = current ? `${current} ${word}` : word;
			if (measureText(fontCss, candidate) <= maxTextWidth + .5) current = candidate;
			else if (!current) {
				if (overflow === "error" && !overflowError) overflowError = `Stamp word ${JSON.stringify(word)} exceeds max_width`;
				else clipped = true;
				lines.push(word);
			} else {
				lines.push(current);
				if (measureText(fontCss, word) > maxTextWidth + .5) {
					if (overflow === "error" && !overflowError) overflowError = `Stamp word ${JSON.stringify(word)} exceeds max_width`;
					else clipped = true;
					lines.push(word);
					current = "";
				} else current = word;
			}
		}
		if (current || words.length === 1 && words[0] === "") lines.push(current);
	}
	let maxLineWidth = 0;
	for (const line of lines) {
		const w = measureText(fontCss, line);
		if (w > maxLineWidth) maxLineWidth = w;
	}
	return {
		lines,
		maxLineWidth,
		overflowError,
		clipped
	};
}
function rotatedBoxBounds(cx, cy, width, height, rotationRad) {
	const hw = width / 2;
	const hh = height / 2;
	const c = Math.abs(Math.cos(rotationRad));
	const s = Math.abs(Math.sin(rotationRad));
	const bw = hw * c + hh * s;
	const bh = hw * s + hh * c;
	return {
		x: cx - bw,
		y: cy - bh,
		width: bw * 2,
		height: bh * 2
	};
}
function stampPaint(annotation, geometry, measureText, options) {
	const { content } = geometry;
	const app = annotation.appearance;
	const anchor = app.anchor ?? "center";
	let anchorX;
	let anchorY;
	if (annotation.target.type === "point") {
		anchorX = content.x + annotation.target.x * content.width;
		anchorY = content.y + annotation.target.y * content.height;
	} else {
		const pt = anchorPoint(geometry.fragments, anchor, content);
		anchorX = pt.x;
		anchorY = pt.y;
	}
	if (app.offset) {
		anchorX += app.offset.x * content.width;
		anchorY += app.offset.y * content.height;
	}
	const fontKey = app.font ?? "sans";
	const fontSizePx = Math.max(8, (app.size ?? .036) * content.height);
	const lineHeightPx = fontSizePx * 1.24;
	const fontCss = stampFontCss(fontKey, fontSizePx);
	const padX = (app.padding?.x ?? .018) * content.width;
	const padY = (app.padding?.y ?? .012) * content.height;
	const symbolSizePx = app.symbol ? fontSizePx * .96 : 0;
	const symbolGapPx = app.symbol && app.text ? fontSizePx * .42 : 0;
	const overflow = app.overflow ?? "error";
	const maxBoxWidth = app.max_width !== void 0 ? app.max_width * content.width : void 0;
	const maxTextWidth = maxBoxWidth !== void 0 ? maxBoxWidth - 2 * padX - symbolSizePx - symbolGapPx : void 0;
	let lines = [];
	let textWidth = 0;
	let overflowError;
	let clipped = false;
	if (app.text !== void 0) {
		const wrapped = wrapStampText(app.text, fontCss, maxTextWidth, overflow, measureText);
		lines = wrapped.lines;
		textWidth = wrapped.maxLineWidth;
		overflowError = wrapped.overflowError;
		clipped = wrapped.clipped;
	}
	const innerWidth = symbolSizePx + symbolGapPx + textWidth;
	const innerHeight = Math.max(symbolSizePx, lines.length > 0 ? lines.length * lineHeightPx : 0);
	const width = maxBoxWidth !== void 0 && overflow === "clip" ? Math.max(2, Math.min(maxBoxWidth, innerWidth + 2 * padX)) : Math.max(2, innerWidth + 2 * padX);
	const height = Math.max(2, innerHeight + 2 * padY);
	const motionType = annotation.motion?.type ?? "none";
	const startScale = annotation.motion?.type === "pop" ? annotation.motion.start_scale ?? 1.35 : 1;
	const maxScale = motionType === "pop" && (annotation.motion?.in_ms ?? 0) > 0 ? Math.max(1, startScale) : 1;
	const radiusPx = Math.min(width / 2, height / 2, (app.radius ?? .012) * content.height);
	const rotationRad = (app.rotation_deg ?? 0) * Math.PI / 180;
	const borderWidthPx = app.border ? Math.max(1, (app.border.width ?? .004) * content.height) : 0;
	const outer = rotatedBoxBounds(anchorX, anchorY, (width + borderWidthPx) * maxScale, (height + borderWidthPx) * maxScale, rotationRad);
	if (!overflowError && overflow === "error" && !options?.allowOffscreen) {
		const tol = 1;
		if (outer.x < content.x - tol || outer.y < content.y - tol || outer.x + outer.width > content.x + content.width + tol || outer.y + outer.height > content.y + content.height + tol) overflowError = "Stamp extends outside the slide-content rectangle; reduce size, padding, or max_width, adjust anchor/offset, or set appearance.overflow: clip";
	}
	return {
		effect: "stamp",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		motion_type: motionType,
		in_ms: annotation.motion?.in_ms ?? 0,
		out_ms: annotation.motion?.out_ms ?? 0,
		start_scale: startScale,
		anchor_x: anchorX,
		anchor_y: anchorY,
		width,
		height,
		padding_x: padX,
		padding_y: padY,
		radius_px: radiusPx,
		rotation_rad: rotationRad,
		color: app.color ?? "#ffffff",
		opacity: app.opacity ?? 1,
		...app.background ? { background: app.background } : {},
		background_opacity: app.background ? app.background_opacity ?? .95 : 0,
		...app.border ? { border: {
			color: app.border.color,
			opacity: app.border.opacity ?? 1,
			width_px: borderWidthPx
		} } : {},
		font_css: fontCss,
		font_size_px: fontSizePx,
		line_height_px: lineHeightPx,
		lines,
		align: app.align ?? "center",
		...app.symbol ? { symbol: app.symbol } : {},
		symbol_size_px: symbolSizePx,
		symbol_gap_px: symbolGapPx,
		clip_content: clipped || overflow === "clip",
		slide_bounds: content,
		...overflowError ? { overflow_error: overflowError } : {},
		...options?.allowOffscreen ? { allow_offscreen: true } : {}
	};
}
function stampMotionState(effect, timeMs) {
	if (timeMs < effect.start_ms || timeMs >= effect.end_ms) return {
		opacity: 0,
		scale: 1
	};
	if (effect.motion_type === "none") return {
		opacity: effect.opacity,
		scale: 1
	};
	const elapsed = timeMs - effect.start_ms;
	const remaining = effect.end_ms - timeMs;
	const fadeOut = effect.out_ms > 0 ? Math.max(0, Math.min(1, remaining / effect.out_ms)) : 1;
	if (effect.motion_type === "fade") {
		const fadeIn = effect.in_ms > 0 ? Math.max(0, Math.min(1, elapsed / effect.in_ms)) : 1;
		return {
			opacity: effect.opacity * Math.min(fadeIn, fadeOut),
			scale: 1
		};
	}
	if (effect.in_ms > 0 && elapsed < effect.in_ms) {
		const raw = Math.max(0, Math.min(1, elapsed / effect.in_ms));
		const eased = 1 - (1 - raw) ** 3;
		const scale = effect.start_scale + (1 - effect.start_scale) * eased;
		const fadeIn = Math.min(1, raw * 1.4);
		return {
			opacity: effect.opacity * Math.min(fadeIn, fadeOut),
			scale
		};
	}
	return {
		opacity: effect.opacity * fadeOut,
		scale: 1
	};
}
function stampVisible(effect) {
	const sb = effect.slide_bounds;
	if (sb.width <= 0 || sb.height <= 0 || effect.width < 2 || effect.height < 2) return false;
	if (effect.allow_offscreen) return true;
	const border = effect.border?.width_px ?? 0;
	const box = rotatedBoxBounds(effect.anchor_x, effect.anchor_y, effect.width + border, effect.height + border, effect.rotation_rad);
	const left = Math.max(sb.x, box.x);
	const top = Math.max(sb.y, box.y);
	const right = Math.min(sb.x + sb.width, box.x + box.width);
	const bottom = Math.min(sb.y + sb.height, box.y + box.height);
	return right - left >= 2 && bottom - top >= 2;
}
function addRoundedRectPath(context, x, y, w, h, r) {
	const rad = Math.max(0, Math.min(w / 2, h / 2, r));
	context.beginPath();
	if (rad <= 0) {
		context.rect(x, y, w, h);
		return;
	}
	context.moveTo(x + rad, y);
	context.lineTo(x + w - rad, y);
	context.arcTo(x + w, y, x + w, y + rad, rad);
	context.lineTo(x + w, y + h - rad);
	context.arcTo(x + w, y + h, x + w - rad, y + h, rad);
	context.lineTo(x + rad, y + h);
	context.arcTo(x, y + h, x, y + h - rad, rad);
	context.lineTo(x, y + rad);
	context.arcTo(x, y, x + rad, y, rad);
	context.closePath();
}
function paintStampSymbol(context, symbol, cx, cy, size, color, alpha) {
	const strokeW = Math.max(2, size * .16);
	context.save();
	context.globalAlpha = alpha;
	context.strokeStyle = color;
	context.fillStyle = color;
	context.lineWidth = strokeW;
	context.lineCap = "round";
	context.lineJoin = "round";
	if (symbol === "check") {
		context.beginPath();
		context.moveTo(cx - size * .36, cy + size * .02);
		context.lineTo(cx - size * .1, cy + size * .28);
		context.lineTo(cx + size * .38, cy - size * .28);
		context.stroke();
	} else if (symbol === "cross") {
		const d = size * .3;
		context.beginPath();
		context.moveTo(cx - d, cy - d);
		context.lineTo(cx + d, cy + d);
		context.moveTo(cx + d, cy - d);
		context.lineTo(cx - d, cy + d);
		context.stroke();
	} else if (symbol === "warning") {
		context.lineWidth = Math.max(1.8, size * .11);
		context.beginPath();
		context.moveTo(cx, cy - size * .4);
		context.lineTo(cx + size * .42, cy + size * .34);
		context.lineTo(cx - size * .42, cy + size * .34);
		context.closePath();
		context.stroke();
		context.beginPath();
		context.moveTo(cx, cy - size * .14);
		context.lineTo(cx, cy + size * .1);
		context.stroke();
		context.beginPath();
		context.ellipse(cx, cy + size * .23, size * .055, size * .055, 0, 0, Math.PI * 2);
		context.fill();
	} else if (symbol === "star") {
		const outer = size * .44;
		const inner = size * .19;
		context.beginPath();
		for (let i = 0; i < 10; i++) {
			const r = i % 2 === 0 ? outer : inner;
			const angle = -Math.PI / 2 + i * Math.PI / 5;
			const px = cx + Math.cos(angle) * r;
			const py = cy + Math.sin(angle) * r;
			if (i === 0) context.moveTo(px, py);
			else context.lineTo(px, py);
		}
		context.closePath();
		context.fill();
	} else if (symbol === "info") {
		context.lineWidth = Math.max(1.8, size * .11);
		context.beginPath();
		context.ellipse(cx, cy, size * .4, size * .4, 0, 0, Math.PI * 2);
		context.stroke();
		context.beginPath();
		context.ellipse(cx, cy - size * .19, size * .055, size * .055, 0, 0, Math.PI * 2);
		context.fill();
		context.beginPath();
		context.moveTo(cx, cy - size * .04);
		context.lineTo(cx, cy + size * .22);
		context.stroke();
	} else if (symbol === "arrow-right") {
		context.beginPath();
		context.moveTo(cx - size * .36, cy);
		context.lineTo(cx + size * .34, cy);
		context.moveTo(cx + size * .08, cy - size * .26);
		context.lineTo(cx + size * .36, cy);
		context.lineTo(cx + size * .08, cy + size * .26);
		context.stroke();
	}
	context.restore();
}
function paintStamp(context, effect, timeMs) {
	const { opacity, scale } = stampMotionState(effect, timeMs);
	if (opacity <= 1e-6 || !stampVisible(effect)) return;
	const sb = effect.slide_bounds;
	context.save();
	if (!effect.allow_offscreen) {
		context.beginPath();
		context.rect(sb.x, sb.y, sb.width, sb.height);
		context.clip();
	}
	context.globalCompositeOperation = "source-over";
	context.translate(effect.anchor_x, effect.anchor_y);
	if (effect.rotation_rad !== 0) context.rotate(effect.rotation_rad);
	if (scale !== 1) context.scale(scale, scale);
	const halfW = effect.width / 2;
	const halfH = effect.height / 2;
	if (effect.background) {
		addRoundedRectPath(context, -halfW, -halfH, effect.width, effect.height, effect.radius_px);
		context.fillStyle = effect.background;
		context.globalAlpha = opacity * effect.background_opacity;
		context.fill();
	}
	if (effect.border) {
		addRoundedRectPath(context, -halfW, -halfH, effect.width, effect.height, effect.radius_px);
		context.strokeStyle = effect.border.color;
		context.lineWidth = effect.border.width_px;
		context.lineJoin = "round";
		context.globalAlpha = opacity * effect.border.opacity;
		context.stroke();
	}
	if (effect.clip_content) {
		addRoundedRectPath(context, -halfW, -halfH, effect.width, effect.height, effect.radius_px);
		context.clip();
	}
	const innerLeft = -halfW + effect.padding_x;
	const innerWidth = Math.max(0, effect.width - 2 * effect.padding_x);
	if (effect.symbol) {
		const symCx = effect.lines.length > 0 ? innerLeft + effect.symbol_size_px / 2 : 0;
		paintStampSymbol(context, effect.symbol, symCx, 0, effect.symbol_size_px, effect.color, opacity);
	}
	if (effect.lines.length > 0) {
		const textAreaLeft = innerLeft + effect.symbol_size_px + effect.symbol_gap_px;
		const textAreaWidth = Math.max(0, innerWidth - effect.symbol_size_px - effect.symbol_gap_px);
		const firstLineY = -(effect.lines.length * effect.line_height_px) / 2 + effect.line_height_px / 2;
		let textX;
		if (effect.align === "left") textX = textAreaLeft;
		else if (effect.align === "right") textX = textAreaLeft + textAreaWidth;
		else textX = textAreaLeft + textAreaWidth / 2;
		context.font = effect.font_css;
		context.fillStyle = effect.color;
		context.textAlign = effect.align;
		context.textBaseline = "middle";
		context.globalAlpha = opacity;
		for (let i = 0; i < effect.lines.length; i++) context.fillText(effect.lines[i], textX, firstLineY + i * effect.line_height_px);
	}
	context.restore();
}
function hasActiveStamp(effects, timeMs) {
	return effects.some((effect) => effect.effect === "stamp" && stampMotionState(effect, timeMs).opacity > 1e-6 && stampVisible(effect));
}
function paintStamps(context, effects, timeMs) {
	for (const effect of effects) if (effect.effect === "stamp") paintStamp(context, effect, timeMs);
}
function arrowPaint(annotation, slideGeometry, resolveTarget, options) {
	const { appearance, motion } = annotation;
	const { content, viewport } = slideGeometry;
	const clipLeft = Math.max(0, content.x);
	const clipTop = Math.max(0, content.y);
	const clipRight = Math.min(viewport.width, content.x + content.width);
	const clipBottom = Math.min(viewport.height, content.y + content.height);
	const slide_bounds = {
		x: clipLeft,
		y: clipTop,
		width: Math.max(0, clipRight - clipLeft),
		height: Math.max(0, clipBottom - clipTop)
	};
	const resolveEndpoint = (endpoint, role) => {
		if ("target" in endpoint) {
			const fragments = resolveTarget(endpoint.target);
			if (!fragments || fragments.length === 0) throw new Error(`Missing geometry for arrow ${role} target ${targetKey(endpoint.target)}`);
			return anchorPoint(fragments, endpoint.anchor, slide_bounds);
		}
		return {
			x: Math.max(slide_bounds.x, Math.min(slide_bounds.x + slide_bounds.width, slide_bounds.x + endpoint.x * slide_bounds.width)),
			y: Math.max(slide_bounds.y, Math.min(slide_bounds.y + slide_bounds.height, slide_bounds.y + endpoint.y * slide_bounds.height))
		};
	};
	const rawFrom = resolveEndpoint(annotation.target.from, "from");
	const rawTo = resolveEndpoint(annotation.target.to, "to");
	const dx = rawTo.x - rawFrom.x;
	const dy = rawTo.y - rawFrom.y;
	const rawLength = Math.hypot(dx, dy);
	const fromPadPx = (annotation.target.from.padding ?? 0) * slide_bounds.height;
	const toPadPx = (annotation.target.to.padding ?? 0) * slide_bounds.height;
	const width_px = Math.max(1, (appearance?.width ?? DEFAULT_ARROW_WIDTH) * slide_bounds.height);
	const head_size_px = Math.max(2, (appearance?.head_size ?? DEFAULT_ARROW_HEAD_SIZE) * slide_bounds.height);
	const base = {
		effect: "arrow",
		start_ms: annotation.start_ms,
		end_ms: annotation.end_ms,
		motion_type: motion ? motion.type : "none",
		in_ms: motion?.in_ms ?? 0,
		out_ms: motion?.out_ms ?? 0,
		color: (appearance?.color ?? DEFAULT_ARROW_COLOR).toLowerCase(),
		opacity: appearance?.opacity ?? DEFAULT_ARROW_OPACITY,
		width_px,
		style: appearance?.style ?? "solid",
		head: appearance?.head ?? "filled",
		head_size_px,
		slide_bounds,
		...options?.allowOffscreen ? { allow_offscreen: true } : {}
	};
	if (rawLength <= 1e-6) return {
		...base,
		start_x: rawFrom.x,
		start_y: rawFrom.y,
		end_x: rawTo.x,
		end_y: rawTo.y,
		ux: 1,
		uy: 0,
		length_px: 0,
		degenerate_reason: "arrow endpoints are coincident"
	};
	const length_px = rawLength - fromPadPx - toPadPx;
	const ux = dx / rawLength;
	const uy = dy / rawLength;
	if (length_px <= 1) return {
		...base,
		start_x: rawFrom.x + ux * fromPadPx,
		start_y: rawFrom.y + uy * fromPadPx,
		end_x: rawTo.x - ux * toPadPx,
		end_y: rawTo.y - uy * toPadPx,
		ux,
		uy,
		length_px: 0,
		degenerate_reason: "arrow endpoint padding collapses the arrow to zero length"
	};
	return {
		...base,
		start_x: rawFrom.x + ux * fromPadPx,
		start_y: rawFrom.y + uy * fromPadPx,
		end_x: rawTo.x - ux * toPadPx,
		end_y: rawTo.y - uy * toPadPx,
		ux,
		uy,
		length_px
	};
}
function arrowVisible(effect) {
	return effect.slide_bounds.width > 0 && effect.slide_bounds.height > 0 && effect.length_px > 1 && effect.width_px > 0 && !effect.degenerate_reason;
}
function arrowMotionState(effect, timeMs) {
	if (effect.motion_type === "none") return {
		opacity: effect.opacity,
		progress: 1
	};
	const inFrac = effect.in_ms > 0 ? Math.max(0, Math.min(1, (timeMs - effect.start_ms) / effect.in_ms)) : 1;
	const outFrac = effect.out_ms > 0 ? Math.max(0, Math.min(1, (effect.end_ms - timeMs) / effect.out_ms)) : 1;
	if (effect.motion_type === "fade") return {
		opacity: effect.opacity * Math.min(inFrac, outFrac),
		progress: 1
	};
	return {
		opacity: effect.opacity * outFrac,
		progress: inFrac
	};
}
function hasActiveArrow(effects, timeMs) {
	return effects.some((effect) => {
		if (effect.effect !== "arrow" || !arrowVisible(effect)) return false;
		const state = arrowMotionState(effect, timeMs);
		return state.opacity > 1e-6 && state.progress > 1e-6;
	});
}
function paintArrow(context, effect, timeMs) {
	if (!arrowVisible(effect)) return;
	const state = arrowMotionState(effect, timeMs);
	if (state.opacity <= 1e-6 || state.progress <= 1e-6) return;
	const curLen = effect.length_px * state.progress;
	if (curLen <= .5) return;
	const { start_x, start_y, ux, uy, width_px, head_size_px, slide_bounds: sb } = effect;
	const px = -uy;
	const py = ux;
	const tipX = start_x + ux * curLen;
	const tipY = start_y + uy * curLen;
	const effectiveHeadLen = Math.min(head_size_px, curLen);
	const headHalfW = effectiveHeadLen * .45;
	const baseX = tipX - ux * effectiveHeadLen;
	const baseY = tipY - uy * effectiveHeadLen;
	const shaftEnd = effect.head === "filled" ? Math.max(0, curLen - effectiveHeadLen) : Math.max(0, curLen - width_px * .25);
	context.save();
	if (!effect.allow_offscreen) {
		context.beginPath();
		context.rect(sb.x, sb.y, sb.width, sb.height);
		context.clip();
	}
	context.globalCompositeOperation = "source-over";
	context.globalAlpha = state.opacity;
	if (shaftEnd > .5) {
		context.strokeStyle = effect.color;
		context.lineWidth = width_px;
		context.lineCap = "butt";
		context.lineJoin = "round";
		context.beginPath();
		if (effect.style === "solid") {
			context.moveTo(start_x, start_y);
			context.lineTo(start_x + ux * shaftEnd, start_y + uy * shaftEnd);
		} else {
			const dash = Math.max(6, Math.round(width_px * 3));
			const gap = Math.max(4, Math.round(width_px * 2));
			for (let pos = 0; pos < shaftEnd; pos += dash + gap) {
				const segEnd = Math.min(shaftEnd, pos + dash);
				if (segEnd > pos) {
					context.moveTo(start_x + ux * pos, start_y + uy * pos);
					context.lineTo(start_x + ux * segEnd, start_y + uy * segEnd);
				}
			}
		}
		context.stroke();
	}
	if (effect.head === "filled") {
		context.fillStyle = effect.color;
		context.beginPath();
		context.moveTo(tipX, tipY);
		context.lineTo(baseX + px * headHalfW, baseY + py * headHalfW);
		context.lineTo(baseX - px * headHalfW, baseY - py * headHalfW);
		context.closePath();
		context.fill();
	} else {
		context.strokeStyle = effect.color;
		context.lineWidth = width_px;
		context.lineCap = "round";
		context.lineJoin = "round";
		context.beginPath();
		context.moveTo(baseX + px * headHalfW, baseY + py * headHalfW);
		context.lineTo(tipX, tipY);
		context.lineTo(baseX - px * headHalfW, baseY - py * headHalfW);
		context.stroke();
	}
	context.restore();
}
function paintArrows(context, effects, timeMs) {
	for (const effect of effects) if (effect.effect === "arrow") paintArrow(context, effect, timeMs);
}
function hasActiveLaser(effects, timeMs) {
	return effects.some((effect) => effect.effect === "laser" && laserFadeFraction(effect, timeMs) > 1e-6 && laserVisible(effect));
}
function paintLaser(context, effect, timeMs) {
	const fade = laserFadeFraction(effect, timeMs);
	if (fade <= 1e-6 || !laserVisible(effect)) return;
	const alpha = effect.opacity * fade;
	const sb = effect.slide_bounds;
	context.save();
	if (!effect.allow_offscreen) {
		context.beginPath();
		context.rect(sb.x, sb.y, sb.width, sb.height);
		context.clip();
	}
	context.globalCompositeOperation = "source-over";
	const trail = evaluateLaserTrail(effect, timeMs);
	context.fillStyle = effect.color;
	for (const pt of trail) {
		const r = Math.max(1, effect.radius_px * (.35 + .65 * pt.weight));
		context.globalAlpha = alpha * .32 * pt.weight * pt.weight;
		context.beginPath();
		context.ellipse(pt.x, pt.y, r, r, 0, 0, Math.PI * 2);
		context.fill();
	}
	const head = evaluateLaserPosition(effect, timeMs);
	if (effect.glow_px > 0) {
		const rings = 6;
		for (let k = rings; k >= 1; k--) {
			const frac = k / rings;
			const r = effect.radius_px + effect.glow_px * frac;
			context.globalAlpha = alpha * .14 * (1 - frac * .72) * (1 - frac * .72);
			context.beginPath();
			context.ellipse(head.x, head.y, r, r, 0, 0, Math.PI * 2);
			context.fill();
		}
	}
	context.fillStyle = effect.color;
	context.globalAlpha = alpha;
	context.beginPath();
	context.ellipse(head.x, head.y, effect.radius_px, effect.radius_px, 0, 0, Math.PI * 2);
	context.fill();
	const coreRadius = Math.max(1, effect.radius_px * .45);
	context.fillStyle = "#ffffff";
	context.globalAlpha = alpha * .85;
	context.beginPath();
	context.ellipse(head.x, head.y, coreRadius, coreRadius, 0, 0, Math.PI * 2);
	context.fill();
	context.restore();
}
function paintLasers(context, effects, timeMs) {
	for (const effect of effects) if (effect.effect === "laser") paintLaser(context, effect, timeMs);
}
function annotationPaint(annotation, geometry, options) {
	switch (annotation.effect) {
		case "highlight": return highlightPaint(annotation, geometry, options);
		case "underline": return underlinePaint(annotation, geometry, options);
		case "spotlight": return spotlightPaint(annotation, geometry);
	}
}
function underlineFragmentsVisible(effect) {
	return effect.fragments.every((fragment) => fragment.rectangle.width > 0 && fragment.rectangle.height > 0);
}
function spotlightAperturesVisible(effect) {
	const { slide_bounds: sb, apertures } = effect;
	if (sb.width <= 0 || sb.height <= 0 || apertures.length === 0) return false;
	return apertures.every((ap) => {
		if (ap.shape === "rounded-rect") return ap.width > 0 && ap.height > 0 && Math.min(ap.x + ap.width, sb.x + sb.width) > Math.max(ap.x, sb.x) && Math.min(ap.y + ap.height, sb.y + sb.height) > Math.max(ap.y, sb.y);
		if (ap.rx <= 0 || ap.ry <= 0) return false;
		const px = Math.max(sb.x, Math.min(sb.x + sb.width, ap.cx));
		const py = Math.max(sb.y, Math.min(sb.y + sb.height, ap.cy));
		return ((px - ap.cx) / ap.rx) ** 2 + ((py - ap.cy) / ap.ry) ** 2 < 1;
	});
}
function spotlightFadeFraction(effect, timeMs) {
	const fadeIn = effect.in_ms > 0 ? (timeMs - effect.start_ms) / effect.in_ms : 1;
	const fadeOut = effect.out_ms > 0 ? (effect.end_ms - timeMs) / effect.out_ms : 1;
	return Math.max(0, Math.min(1, fadeIn, fadeOut));
}
function parseHexRgb$1(color) {
	return [
		Number.parseInt(color.slice(1, 3), 16),
		Number.parseInt(color.slice(3, 5), 16),
		Number.parseInt(color.slice(5, 7), 16)
	];
}
function formatHexRgb([r, g, b]) {
	const hex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
	return `#${hex(r)}${hex(g)}${hex(b)}`;
}
function buildFeatherSteps(eraseScale, softnessPx) {
	if (eraseScale <= 0) return [];
	const count = softnessPx > 0 ? Math.min(24, Math.max(4, Math.ceil(softnessPx / 2))) : 0;
	if (count === 0) return [{
		expandPx: 0,
		stepAlpha: eraseScale
	}];
	const steps = [];
	let nextCumulativeErase = 0;
	for (let k = count; k >= 0; k--) {
		const t = k / (count + 1);
		const cumulativeErase = eraseScale * (1 - t * t * (3 - 2 * t));
		const denom = 1 - nextCumulativeErase;
		const stepAlpha = denom > 1e-9 ? Math.max(0, Math.min(1, (cumulativeErase - nextCumulativeErase) / denom)) : 0;
		const expandPx = k === 0 ? 0 : softnessPx * k / count;
		if (stepAlpha > 0) steps.push({
			expandPx,
			stepAlpha
		});
		nextCumulativeErase = cumulativeErase;
	}
	return steps;
}
function evaluateSpotlights(effects, timeMs) {
	const active = [];
	let maxDim = 0;
	let minLeft = Infinity;
	let minTop = Infinity;
	let maxRight = -Infinity;
	let maxBottom = -Infinity;
	for (const effect of effects) {
		if (effect.effect !== "spotlight") continue;
		const sb = effect.slide_bounds;
		if (sb.width <= 0 || sb.height <= 0) continue;
		const dimOpacity = effect.opacity * spotlightFadeFraction(effect, timeMs);
		if (dimOpacity <= 1e-6) continue;
		if (dimOpacity > maxDim) maxDim = dimOpacity;
		if (sb.x < minLeft) minLeft = sb.x;
		if (sb.y < minTop) minTop = sb.y;
		if (sb.x + sb.width > maxRight) maxRight = sb.x + sb.width;
		if (sb.y + sb.height > maxBottom) maxBottom = sb.y + sb.height;
		active.push({
			effect,
			dimOpacity,
			rgb: parseHexRgb$1(effect.color)
		});
	}
	if (!active.length || maxDim <= 1e-6 || !(minLeft < maxRight && minTop < maxBottom)) return void 0;
	let weightSum = 0;
	let rSum = 0;
	let gSum = 0;
	let bSum = 0;
	for (const item of active) {
		weightSum += item.dimOpacity;
		rSum += item.dimOpacity * item.rgb[0];
		gSum += item.dimOpacity * item.rgb[1];
		bSum += item.dimOpacity * item.rgb[2];
	}
	const rgb = [
		Math.round(rSum / weightSum),
		Math.round(gSum / weightSum),
		Math.round(bSum / weightSum)
	];
	const items = active.map(({ effect, dimOpacity }) => {
		const eraseScale = Math.max(0, Math.min(1, dimOpacity / maxDim));
		return {
			effect,
			dimOpacity,
			eraseScale,
			steps: buildFeatherSteps(eraseScale, effect.softness_px)
		};
	});
	return {
		bounds: {
			x: minLeft,
			y: minTop,
			width: maxRight - minLeft,
			height: maxBottom - minTop
		},
		rgb,
		color: formatHexRgb(rgb),
		backdropOpacity: maxDim,
		items
	};
}
function hasActiveSpotlight(effects, timeMs) {
	return evaluateSpotlights(effects, timeMs) !== void 0;
}
function addExpandedApertureSubpath(context, aperture, expandPx) {
	if (aperture.shape === "rounded-rect") {
		const ew = aperture.width + 2 * expandPx;
		const eh = aperture.height + 2 * expandPx;
		if (ew <= 0 || eh <= 0) return;
		const ex = aperture.x - expandPx;
		const ey = aperture.y - expandPx;
		const er = Math.max(0, Math.min(ew / 2, eh / 2, aperture.radius + expandPx));
		if (er <= 0) {
			context.moveTo(ex, ey);
			context.lineTo(ex + ew, ey);
			context.lineTo(ex + ew, ey + eh);
			context.lineTo(ex, ey + eh);
			context.closePath();
			return;
		}
		context.moveTo(ex + er, ey);
		context.lineTo(ex + ew - er, ey);
		context.arcTo(ex + ew, ey, ex + ew, ey + er, er);
		context.lineTo(ex + ew, ey + eh - er);
		context.arcTo(ex + ew, ey + eh, ex + ew - er, ey + eh, er);
		context.lineTo(ex + er, ey + eh);
		context.arcTo(ex, ey + eh, ex, ey + eh - er, er);
		context.lineTo(ex, ey + er);
		context.arcTo(ex, ey, ex + er, ey, er);
		context.closePath();
		return;
	}
	const erx = aperture.rx + expandPx;
	const ery = aperture.ry + expandPx;
	if (erx <= 0 || ery <= 0) return;
	context.moveTo(aperture.cx + erx, aperture.cy);
	context.ellipse(aperture.cx, aperture.cy, erx, ery, 0, 0, Math.PI * 2);
	context.closePath();
}
function paintSpotlightMask(context, effects, timeMs) {
	const state = evaluateSpotlights(effects, timeMs);
	if (!state) return void 0;
	const view = activeViewTransform(effects, timeMs);
	const maskBounds = view ? view.source : state.bounds;
	context.save();
	context.beginPath();
	if (view) context.rect(view.source.x, view.source.y, view.source.width, view.source.height);
	else for (const { effect } of state.items) {
		const sb = effect.slide_bounds;
		context.rect(sb.x, sb.y, sb.width, sb.height);
	}
	context.clip();
	context.fillStyle = state.color;
	context.globalAlpha = state.backdropOpacity;
	context.globalCompositeOperation = "source-over";
	context.fillRect(maskBounds.x, maskBounds.y, maskBounds.width, maskBounds.height);
	context.fillStyle = "#000000";
	context.globalCompositeOperation = "destination-out";
	for (const item of state.items) {
		if (!item.effect.apertures.length || !item.steps.length) continue;
		context.save();
		const sb = view ? view.source : item.effect.slide_bounds;
		context.beginPath();
		context.rect(sb.x, sb.y, sb.width, sb.height);
		context.clip();
		for (const step of item.steps) {
			context.globalAlpha = step.stepAlpha;
			context.beginPath();
			for (const aperture of item.effect.apertures) addExpandedApertureSubpath(context, aperture, step.expandPx);
			context.fill();
		}
		context.restore();
	}
	context.restore();
	return maskBounds;
}
function underlineWipeFractions(effect, timeMs) {
	return {
		wipeStart: effect.out_ms > 0 && timeMs > effect.end_ms - effect.out_ms ? Math.max(0, Math.min(1, 1 - (effect.end_ms - timeMs) / effect.out_ms)) : 0,
		wipeEnd: effect.in_ms > 0 && timeMs < effect.start_ms + effect.in_ms ? Math.max(0, Math.min(1, (timeMs - effect.start_ms) / effect.in_ms)) : 1
	};
}
function underlineFragmentPrimitives(fragment, spanLeft, spanRight) {
	const { rectangle, color, opacity, blend, style } = fragment;
	if (spanRight <= spanLeft || rectangle.height <= 0) return [];
	if (style === "solid") return [{
		rectangle: {
			x: spanLeft,
			y: rectangle.y,
			width: spanRight - spanLeft,
			height: rectangle.height
		},
		color,
		opacity,
		blend
	}];
	const primitives = [];
	const dash = Math.max(6, Math.round(rectangle.height * 3));
	const gap = Math.max(4, Math.round(rectangle.height * 2));
	const rightEdge = rectangle.x + rectangle.width;
	for (let pos = rectangle.x; pos < rightEdge; pos += dash + gap) {
		const left = Math.max(spanLeft, pos);
		const right = Math.min(spanRight, rightEdge, pos + dash);
		if (right > left) primitives.push({
			rectangle: {
				x: left,
				y: rectangle.y,
				width: right - left,
				height: rectangle.height
			},
			color,
			opacity,
			blend
		});
	}
	return primitives;
}
function effectPrimitives(effects, timeMs) {
	const primitives = [];
	for (const effect of effects) switch (effect.effect) {
		case "highlight":
			for (const fragment of effect.fragments) {
				if (fragment.fill.rectangle.width > 0 && fragment.fill.rectangle.height > 0) primitives.push(fragment.fill);
				if (fragment.bottom_border && fragment.bottom_border.rectangle.width > 0 && fragment.bottom_border.rectangle.height > 0) primitives.push(fragment.bottom_border);
			}
			break;
		case "underline": {
			const totalWidth = effect.fragments.reduce((sum, fragment) => sum + Math.max(0, fragment.rectangle.width), 0);
			if (totalWidth <= 0) break;
			const { wipeStart, wipeEnd } = underlineWipeFractions(effect, timeMs);
			if (wipeEnd <= wipeStart) break;
			const globalStart = Math.round(totalWidth * wipeStart);
			const globalEnd = Math.round(totalWidth * wipeEnd);
			let cursor = 0;
			for (const fragment of effect.fragments) {
				const width = Math.max(0, fragment.rectangle.width);
				const localStart = Math.max(0, globalStart - cursor);
				const localEnd = Math.min(width, globalEnd - cursor);
				cursor += width;
				if (localEnd > localStart) primitives.push(...underlineFragmentPrimitives(fragment, fragment.rectangle.x + localStart, fragment.rectangle.x + localEnd));
			}
			break;
		}
	}
	return primitives;
}
function groupEffectsByBlend(effects, timeMs) {
	const groups = [];
	for (const primitive of effectPrimitives(effects, timeMs)) {
		const current = groups.at(-1);
		if (current?.blend === "source-over" && primitive.blend === "source-over") current.primitives.push(primitive);
		else groups.push({
			blend: primitive.blend,
			primitives: [primitive]
		});
	}
	return groups;
}
function paintPrimitives(context, primitives, options) {
	const backdrop = options?.backdrop ?? true;
	for (const paint of primitives) {
		const { x, y, width, height } = paint.rectangle;
		if (width <= 0 || height <= 0) continue;
		context.save();
		context.fillStyle = paint.color;
		context.globalAlpha = paint.opacity;
		context.globalCompositeOperation = backdrop ? paint.blend : "source-over";
		context.fillRect(x, y, width, height);
		context.restore();
	}
}
function sceneEffectsAt(scene, ms, viewport, annotations, cameras, measureText, observations) {
	const effects = [];
	const base = {
		viewport,
		content: {
			x: 0,
			y: 0,
			width: viewport.width,
			height: viewport.height
		}
	};
	const sceneCameras = cameras.filter((camera) => camera.scene === scene);
	if (observations) effects.push(...cameraEffects(sceneCameras, observations));
	else {
		const previous = /* @__PURE__ */ new Map();
		for (const camera of sceneCameras) {
			const fragments = camera.target.type === "region" ? [camera.target] : [];
			const effect = cameraPaint(camera, {
				...base,
				fragments
			}, {
				fromSource: previous.get(camera.visit),
				clampToSlide: true
			});
			previous.set(camera.visit, effect.to_source);
			if (ms >= camera.start_ms && ms < camera.end_ms) effects.push(effect);
		}
	}
	for (const annotation of annotations) {
		if (annotation.scene !== scene || ms < annotation.start_ms || ms >= annotation.end_ms) continue;
		const geometry = (target) => {
			if (observations) return findTargetGeometry(observations, annotation, target);
			if (target.type === "slide") return {
				...base,
				fragments: []
			};
			if (target.type === "region") return {
				...base,
				fragments: [target]
			};
		};
		switch (annotation.effect) {
			case "highlight":
			case "underline":
			case "spotlight": {
				const record = geometry(annotation.target);
				if (!record) continue;
				const effect = annotationPaint(annotation, record);
				if (effect.effect === "underline" && !underlineFragmentsVisible(effect)) continue;
				if (effect.effect === "spotlight" && !spotlightAperturesVisible(effect)) continue;
				effects.push(effect);
				break;
			}
			case "laser":
			case "arrow": {
				const slide = geometry({ type: "slide" });
				if (!slide) continue;
				const fragments = /* @__PURE__ */ new Map();
				const targets = annotationTargets(annotation).filter((target) => target.type !== "slide");
				for (const target of targets) {
					const boxes = geometry(target)?.fragments;
					if (boxes?.length) fragments.set(targetKey(target), boxes);
				}
				if (fragments.size !== targets.length) continue;
				const resolve = (target) => fragments.get(targetKey(target));
				if (annotation.effect === "laser") {
					const effect = laserPaint(annotation, slide, resolve);
					if (laserVisible(effect)) effects.push(effect);
				} else {
					const effect = arrowPaint(annotation, slide, resolve);
					if (arrowVisible(effect)) effects.push(effect);
				}
				break;
			}
			case "stamp": {
				const record = geometry(annotation.target.type === "point" ? { type: "slide" } : annotation.target);
				if (!record) continue;
				const effect = stampPaint(annotation, record, measureText);
				if (!effect.overflow_error && stampVisible(effect)) effects.push(effect);
				break;
			}
		}
	}
	return effects;
}
function brandingFontFamily(font) {
	switch (font) {
		case "mono": return "SlideVideoMono";
		case "serif": return "SlideVideoSerif";
		default: return "SlideVideoSans";
	}
}
function brandingFontCss(font, weight, sizePx) {
	return `${font === "serif" ? "italic " : ""}${weight} ${Math.max(1, Math.round(sizePx))}px ${brandingFontFamily(font)}`;
}
function parseHexRgb(hex) {
	const clean = hex.startsWith("#") ? hex.slice(1) : hex;
	return [
		Number.parseInt(clean.slice(0, 2), 16) || 0,
		Number.parseInt(clean.slice(2, 4), 16) || 0,
		Number.parseInt(clean.slice(4, 6), 16) || 0
	];
}
function hexWithAlpha(hex, alpha) {
	const [r, g, b] = parseHexRgb(hex);
	return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(4)})`;
}
function contrastTextColor(hexBackground) {
	const [r, g, b] = parseHexRgb(hexBackground).map((channel) => {
		const s = channel / 255;
		return s <= .03928 ? s / 12.92 : Math.pow((s + .055) / 1.055, 2.4);
	});
	return .2126 * r + .7152 * g + .0722 * b > .36 ? "#0f172a" : "#f8fafc";
}
function brandingAtTime(branding, timeMs) {
	if (!branding?.scenes.length) return void 0;
	for (let i = branding.scenes.length - 1; i >= 0; i--) {
		const entry = branding.scenes[i];
		if (timeMs >= entry.start_ms && timeMs < entry.end_ms) return entry;
	}
	const last = branding.scenes.at(-1);
	if (last && timeMs >= last.start_ms) return last;
	return branding.scenes[0];
}
function computeStageLayout(viewport, scene) {
	if (!scene || !scene.visible || scene.mode !== "frame") return {
		framed: false,
		content: {
			x: 0,
			y: 0,
			width: viewport.width,
			height: viewport.height
		},
		radiusPx: 0
	};
	const padX = Math.round(viewport.width * scene.frame_padding);
	const padBottom = Math.round(viewport.height * scene.frame_padding);
	const topBarHeight = Math.round(viewport.height * .072);
	const padTop = topBarHeight + Math.round(viewport.height * .018);
	const availW = Math.max(2, viewport.width - padX * 2);
	const availH = Math.max(2, viewport.height - padTop - padBottom);
	const scale = Math.min(availW / viewport.width, availH / viewport.height);
	const width = Math.max(2, Math.round(viewport.width * scale));
	const height = Math.max(2, Math.round(viewport.height * scale));
	const x = Math.round((viewport.width - width) / 2);
	const y = Math.round(padTop + (availH - height) / 2);
	const radiusPx = Math.round(Math.min(viewport.width, viewport.height) * scene.frame_radius);
	const barTop = Math.round(viewport.height * .016);
	return {
		framed: true,
		content: {
			x,
			y,
			width,
			height
		},
		radiusPx,
		chromeBar: {
			x,
			y: barTop,
			width,
			height: Math.max(16, topBarHeight - barTop)
		}
	};
}
function traceRoundedRect(ctx, rect, radius) {
	const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
	const { x, y, width: w, height: h } = rect;
	ctx.beginPath();
	if (r <= .5) {
		ctx.rect(x, y, w, h);
		return;
	}
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}
function fitLogoSize(logo, maxW, maxH) {
	const scale = Math.min(maxW / Math.max(1, logo.width), maxH / Math.max(1, logo.height));
	return {
		width: Math.max(1, logo.width * scale),
		height: Math.max(1, logo.height * scale)
	};
}
function wrapTextLines(text, maxWidth, fontCss, measureText, maxLines) {
	const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
	const lines = [];
	for (let p = 0; p < paragraphs.length; p++) {
		const words = paragraphs[p].trim().split(/\s+/).filter(Boolean);
		if (!words.length) continue;
		let current = words[0];
		for (let i = 1; i < words.length; i++) {
			const candidate = `${current} ${words[i]}`;
			if (measureText(fontCss, candidate) <= maxWidth) current = candidate;
			else {
				lines.push(truncateText(current, maxWidth, fontCss, measureText));
				current = words[i];
				if (lines.length >= maxLines - 1) {
					const rest = words.slice(i).join(" ");
					const finalSource = paragraphs.slice(p + 1).some((item) => item.trim().length > 0) ? `${rest} ...` : rest;
					lines.push(truncateText(finalSource, maxWidth, fontCss, measureText));
					return lines.slice(0, maxLines);
				}
			}
		}
		const hasMoreParagraphs = paragraphs.slice(p + 1).some((item) => item.trim().length > 0);
		const finalText = lines.length === maxLines - 1 && hasMoreParagraphs ? `${current} ...` : current;
		lines.push(truncateText(finalText, maxWidth, fontCss, measureText));
		if (lines.length >= maxLines) return lines.slice(0, maxLines);
	}
	return lines.length ? lines : [truncateText(text.trim(), maxWidth, fontCss, measureText)];
}
function truncateText(text, maxWidth, fontCss, measureText) {
	if (maxWidth <= 0) return "";
	if (measureText(fontCss, text) <= maxWidth) return text;
	const ellipsis = "...";
	let end = text.length;
	while (end > 1 && measureText(fontCss, `${text.slice(0, end).trimEnd()}${ellipsis}`) > maxWidth) end--;
	return `${text.slice(0, end).trimEnd()}${ellipsis}`;
}
function clampRectToViewport(rect, viewport, pad = 0) {
	const x0 = Math.max(0, Math.floor(rect.x - pad));
	const y0 = Math.max(0, Math.floor(rect.y - pad));
	const x1 = Math.min(viewport.width, Math.ceil(rect.x + rect.width + pad));
	const y1 = Math.min(viewport.height, Math.ceil(rect.y + rect.height + pad));
	if (x1 <= x0 || y1 <= y0) return void 0;
	return {
		x: x0,
		y: y0,
		width: x1 - x0,
		height: y1 - y0
	};
}
function paintBrandingChrome(ctx, viewport, scene, logo, measureText) {
	if (!scene || !scene.visible) return void 0;
	const measure = measureText ?? ((font, value) => {
		ctx.font = font;
		return ctx.measureText(value).width;
	});
	const primaryText = scene.title ?? "";
	const secondaryText = scene.scene_title ?? scene.subtitle ?? "";
	if (!Boolean(logo || primaryText || secondaryText)) return void 0;
	ctx.save();
	ctx.globalAlpha = scene.opacity;
	if (scene.mode === "corner") {
		const marginX = Math.round(viewport.width * .022);
		const marginY = Math.round(viewport.height * .024);
		const padX = Math.round(viewport.height * .016);
		const padY = Math.round(viewport.height * .011);
		const gap = Math.round(viewport.height * .012);
		const titleSize = Math.max(12, Math.round(viewport.height * .02));
		const subSize = Math.max(10, Math.round(viewport.height * .016));
		const titleFont = brandingFontCss(scene.font, 700, titleSize);
		const subFont = brandingFontCss(scene.font, 500, subSize);
		const maxPillWidth = Math.round(viewport.width * .44);
		const logoSize = logo ? fitLogoSize(logo, Math.round(viewport.height * .06), Math.round(viewport.height * .032)) : void 0;
		const textAvail = maxPillWidth - padX * 2 - (logoSize ? logoSize.width + gap : 0);
		const drawnTitle = primaryText ? truncateText(primaryText, textAvail, titleFont, measure) : "";
		const titleW = drawnTitle ? measure(titleFont, drawnTitle) : 0;
		const sepW = drawnTitle && secondaryText ? Math.round(viewport.height * .018) : 0;
		const drawnSub = secondaryText ? truncateText(secondaryText, Math.max(0, textAvail - titleW - sepW), subFont, measure) : "";
		const subW = drawnSub ? measure(subFont, drawnSub) : 0;
		const contentW = (logoSize ? logoSize.width : 0) + (logoSize && (drawnTitle || drawnSub) ? gap : 0) + titleW + (drawnTitle && drawnSub ? sepW : 0) + subW;
		const contentH = Math.max(logoSize?.height ?? 0, titleSize * 1.15);
		const pillW = Math.round(contentW + padX * 2);
		const pillH = Math.round(contentH + padY * 2);
		const pillX = scene.position.endsWith("right") ? viewport.width - marginX - pillW : marginX;
		const pillY = scene.position.startsWith("bottom") ? viewport.height - marginY - pillH : marginY;
		const pillRect = {
			x: pillX,
			y: pillY,
			width: pillW,
			height: pillH
		};
		traceRoundedRect(ctx, pillRect, Math.round(pillH * .3));
		ctx.fillStyle = hexWithAlpha(scene.background, .84);
		ctx.fill();
		ctx.strokeStyle = hexWithAlpha(scene.text, .14);
		ctx.lineWidth = Math.max(1, Math.round(viewport.height * .0014));
		ctx.stroke();
		let cursorX = pillX + padX;
		const centerY = pillY + pillH / 2;
		if (logo && logoSize) {
			ctx.drawImage(logo, cursorX, centerY - logoSize.height / 2, logoSize.width, logoSize.height);
			cursorX += logoSize.width + gap;
		}
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		if (drawnTitle) {
			ctx.font = titleFont;
			ctx.fillStyle = scene.text;
			ctx.fillText(drawnTitle, cursorX, centerY + 1);
			cursorX += titleW;
		}
		if (drawnTitle && drawnSub) {
			ctx.beginPath();
			ctx.arc(cursorX + sepW / 2, centerY, Math.max(2, Math.round(viewport.height * .003)), 0, Math.PI * 2);
			ctx.fillStyle = scene.accent;
			ctx.fill();
			cursorX += sepW;
		}
		if (drawnSub) {
			ctx.font = subFont;
			ctx.fillStyle = hexWithAlpha(scene.text, .78);
			ctx.fillText(drawnSub, cursorX, centerY + 1);
		}
		ctx.restore();
		return clampRectToViewport(pillRect, viewport, Math.max(2, Math.round(viewport.height * .002)));
	}
	if (scene.mode === "split") {
		const marginX = Math.round(viewport.width * .02);
		const marginY = Math.round(viewport.height * .022);
		const padX = Math.round(viewport.height * .015);
		const padY = Math.round(viewport.height * .009);
		const gap = Math.round(viewport.height * .01);
		const badgeSize = Math.max(11, Math.round(viewport.height * .017));
		const badgeFont = brandingFontCss(scene.font, 600, badgeSize);
		let maxH = 0;
		if (logo) {
			const logoSize = fitLogoSize(logo, Math.round(viewport.height * .064), Math.round(viewport.height * .032));
			const leftW = Math.round(logoSize.width + padX * 1.4);
			const leftH = Math.round(logoSize.height + padY * 1.6);
			maxH = Math.max(maxH, leftH);
			const leftRect = {
				x: marginX,
				y: marginY,
				width: leftW,
				height: leftH
			};
			traceRoundedRect(ctx, leftRect, Math.round(leftH * .32));
			ctx.fillStyle = hexWithAlpha(scene.background, .8);
			ctx.fill();
			ctx.strokeStyle = hexWithAlpha(scene.accent, .35);
			ctx.lineWidth = Math.max(1, Math.round(viewport.height * .0014));
			ctx.stroke();
			ctx.drawImage(logo, leftRect.x + (leftRect.width - logoSize.width) / 2, leftRect.y + (leftRect.height - logoSize.height) / 2, logoSize.width, logoSize.height);
		}
		const topicText = scene.scene_title ?? scene.subtitle ?? primaryText;
		if (topicText) {
			const maxBadgeW = Math.round(viewport.width * .38);
			const dotR = Math.max(2.5, Math.round(viewport.height * .0034));
			const drawn = truncateText(topicText, maxBadgeW - padX * 2 - dotR * 2 - gap, badgeFont, measure);
			const textW = measure(badgeFont, drawn);
			const rightW = Math.round(padX * 2 + dotR * 2 + gap + textW);
			const rightH = Math.round(badgeSize * 1.25 + padY * 2);
			maxH = Math.max(maxH, rightH);
			const rightRect = {
				x: viewport.width - marginX - rightW,
				y: marginY,
				width: rightW,
				height: rightH
			};
			traceRoundedRect(ctx, rightRect, Math.round(rightH * .5));
			ctx.fillStyle = hexWithAlpha(scene.background, .82);
			ctx.fill();
			ctx.strokeStyle = hexWithAlpha(scene.accent, .45);
			ctx.lineWidth = Math.max(1, Math.round(viewport.height * .0014));
			ctx.stroke();
			const centerY = rightRect.y + rightRect.height / 2;
			ctx.beginPath();
			ctx.arc(rightRect.x + padX + dotR, centerY, dotR, 0, Math.PI * 2);
			ctx.fillStyle = scene.accent;
			ctx.fill();
			ctx.font = badgeFont;
			ctx.textAlign = "left";
			ctx.textBaseline = "middle";
			ctx.fillStyle = scene.text;
			ctx.fillText(drawn, rightRect.x + padX + dotR * 2 + gap, centerY + 1);
		}
		ctx.restore();
		return maxH > 0 ? clampRectToViewport({
			x: marginX,
			y: marginY,
			width: viewport.width - marginX * 2,
			height: maxH
		}, viewport, Math.max(2, Math.round(viewport.height * .002))) : void 0;
	}
	if (scene.mode === "header" || scene.mode === "footer") {
		const isHeader = scene.mode === "header";
		const barH = Math.round(viewport.height * (isHeader ? .066 : .06));
		const barY = isHeader ? 0 : viewport.height - barH;
		const padX = Math.round(viewport.width * .026);
		const rightSafePad = isHeader ? padX : Math.round(viewport.width * .14);
		const gap = Math.round(viewport.height * .014);
		const titleSize = Math.max(13, Math.round(viewport.height * .022));
		const subSize = Math.max(11, Math.round(viewport.height * .018));
		const titleFont = brandingFontCss(scene.font, 700, titleSize);
		const subFont = brandingFontCss(scene.font, 500, subSize);
		ctx.fillStyle = hexWithAlpha(scene.background, .9);
		ctx.fillRect(0, barY, viewport.width, barH);
		const accentH = Math.max(2, Math.round(viewport.height * .0028));
		ctx.fillStyle = scene.accent;
		ctx.fillRect(0, isHeader ? barY + barH - accentH : barY, viewport.width, accentH);
		const centerY = barY + barH / 2;
		let leftX = padX;
		if (logo) {
			const logoSize = fitLogoSize(logo, Math.round(viewport.height * .09), Math.round(barH * .56));
			ctx.drawImage(logo, leftX, centerY - logoSize.height / 2, logoSize.width, logoSize.height);
			leftX += logoSize.width + gap;
		}
		ctx.textBaseline = "middle";
		if (primaryText) {
			ctx.font = titleFont;
			ctx.textAlign = "left";
			ctx.fillStyle = scene.text;
			const maxLeftW = Math.round(viewport.width * .48);
			ctx.fillText(truncateText(primaryText, maxLeftW, titleFont, measure), leftX, centerY + 1);
		}
		if (secondaryText) {
			ctx.font = subFont;
			ctx.textAlign = "right";
			ctx.fillStyle = hexWithAlpha(scene.text, .8);
			const text = truncateText(secondaryText, Math.round(viewport.width * .36), subFont, measure);
			const rightX = viewport.width - rightSafePad;
			const textW = measure(subFont, text);
			ctx.beginPath();
			ctx.arc(rightX - textW - Math.round(viewport.height * .012), centerY, Math.max(2.5, Math.round(viewport.height * .0035)), 0, Math.PI * 2);
			ctx.fillStyle = scene.accent;
			ctx.fill();
			ctx.fillStyle = hexWithAlpha(scene.text, .86);
			ctx.fillText(text, rightX, centerY + 1);
		}
		ctx.restore();
		return clampRectToViewport({
			x: 0,
			y: barY,
			width: viewport.width,
			height: barH
		}, viewport);
	}
	const bar = computeStageLayout(viewport, scene).chromeBar;
	if (bar) {
		const centerY = bar.y + bar.height / 2;
		const gap = Math.round(viewport.height * .014);
		const titleSize = Math.max(13, Math.round(viewport.height * .022));
		const subSize = Math.max(11, Math.round(viewport.height * .018));
		const titleFont = brandingFontCss(scene.font, 700, titleSize);
		const subFont = brandingFontCss(scene.font, 500, subSize);
		let leftX = bar.x;
		if (logo) {
			const logoSize = fitLogoSize(logo, Math.round(viewport.height * .095), Math.round(bar.height * .68));
			ctx.drawImage(logo, leftX, centerY - logoSize.height / 2, logoSize.width, logoSize.height);
			leftX += logoSize.width + gap;
		}
		ctx.textBaseline = "middle";
		if (primaryText) {
			ctx.font = titleFont;
			ctx.textAlign = "left";
			ctx.fillStyle = scene.text;
			ctx.fillText(truncateText(primaryText, Math.round(bar.width * .52), titleFont, measure), leftX, centerY + 1);
		}
		if (secondaryText) {
			ctx.font = subFont;
			const text = truncateText(secondaryText, Math.round(bar.width * .38), subFont, measure);
			const textW = measure(subFont, text);
			const pillPadX = Math.round(viewport.height * .014);
			const pillH = Math.round(subSize * 1.75);
			const pillW = Math.round(textW + pillPadX * 2);
			const pillRect = {
				x: bar.x + bar.width - pillW,
				y: Math.round(centerY - pillH / 2),
				width: pillW,
				height: pillH
			};
			traceRoundedRect(ctx, pillRect, Math.round(pillH / 2));
			ctx.fillStyle = hexWithAlpha(scene.accent, .16);
			ctx.fill();
			ctx.strokeStyle = hexWithAlpha(scene.accent, .45);
			ctx.lineWidth = Math.max(1, Math.round(viewport.height * .0014));
			ctx.stroke();
			ctx.textAlign = "center";
			ctx.fillStyle = scene.text;
			ctx.fillText(text, pillRect.x + pillRect.width / 2, centerY + 1);
		}
	}
	ctx.restore();
	return bar ? clampRectToViewport(bar, viewport, 2) : void 0;
}
function paintCard(ctx, viewport, card, branding, logo, measureText) {
	const measure = measureText ?? ((font, value) => {
		ctx.font = font;
		return ctx.measureText(value).width;
	});
	const bg = card.background ?? branding?.background ?? "#0f172a";
	const accent = card.accent ?? branding?.accent ?? "#38bdf8";
	const text = card.text ?? (card.background ? contrastTextColor(bg) : branding?.text ?? contrastTextColor(bg));
	const font = card.font ?? branding?.font ?? "sans";
	const { width: w, height: h } = viewport;
	ctx.save();
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, w, h);
	ctx.fillStyle = hexWithAlpha(accent, .09);
	ctx.fillRect(0, 0, w, Math.max(4, Math.round(h * .008)));
	const insetMargin = Math.round(Math.min(w, h) * .045);
	traceRoundedRect(ctx, {
		x: insetMargin,
		y: insetMargin,
		width: w - insetMargin * 2,
		height: h - insetMargin * 2
	}, Math.round(Math.min(w, h) * .02));
	ctx.strokeStyle = hexWithAlpha(text, .09);
	ctx.lineWidth = Math.max(1, Math.round(h * .0016));
	ctx.stroke();
	if (card.layout === "section") {
		const leftX = Math.round(w * .11);
		const maxTextW = Math.round(w * .76);
		const barW = Math.max(4, Math.round(w * .0055));
		if (logo) {
			const logoSize = fitLogoSize(logo, Math.round(w * .14), Math.round(h * .06));
			ctx.drawImage(logo, leftX, Math.round(h * .11), logoSize.width, logoSize.height);
		}
		const badgeSize = Math.max(13, Math.round(h * .024));
		const badgeFont = brandingFontCss(font, 700, badgeSize);
		const titleSize = Math.max(28, Math.round(h * .068));
		const titleFont = brandingFontCss(font, 700, titleSize);
		const subSize = Math.max(16, Math.round(h * .032));
		const subFont = brandingFontCss(font, 400, subSize);
		const titleLines = wrapTextLines(card.title, maxTextW, titleFont, measure, 3);
		const subLines = card.subtitle ? wrapTextLines(card.subtitle, maxTextW, subFont, measure, 3) : [];
		const titleLineH = Math.round(titleSize * 1.18);
		const subLineH = Math.round(subSize * 1.42);
		const badgeH = card.badge ? Math.round(badgeSize * 1.9) : 0;
		const badgeGap = card.badge ? Math.round(h * .028) : 0;
		const subGap = subLines.length ? Math.round(h * .026) : 0;
		const totalH = badgeH + badgeGap + titleLines.length * titleLineH + subGap + subLines.length * subLineH;
		let cursorY = Math.round((h - totalH) / 2);
		traceRoundedRect(ctx, {
			x: leftX - Math.round(w * .028),
			y: cursorY,
			width: barW,
			height: totalH
		}, barW / 2);
		ctx.fillStyle = accent;
		ctx.fill();
		ctx.textAlign = "left";
		ctx.textBaseline = "middle";
		if (card.badge) {
			const badgePadX = Math.round(h * .016);
			const badgeMaxTextW = Math.max(1, maxTextW - badgePadX * 2);
			const badgeText = truncateText(card.badge, badgeMaxTextW, badgeFont, measure);
			const badgeW = Math.min(maxTextW, Math.round(measure(badgeFont, badgeText) + badgePadX * 2));
			traceRoundedRect(ctx, {
				x: leftX,
				y: cursorY,
				width: badgeW,
				height: badgeH
			}, Math.round(badgeH / 2));
			ctx.fillStyle = hexWithAlpha(accent, .16);
			ctx.fill();
			ctx.strokeStyle = hexWithAlpha(accent, .5);
			ctx.lineWidth = Math.max(1, Math.round(h * .0016));
			ctx.stroke();
			ctx.font = badgeFont;
			ctx.fillStyle = accent;
			ctx.fillText(badgeText, leftX + badgePadX, cursorY + badgeH / 2 + 1, badgeMaxTextW);
			cursorY += badgeH + badgeGap;
		}
		ctx.font = titleFont;
		ctx.fillStyle = text;
		for (const line of titleLines) {
			ctx.fillText(line, leftX, cursorY + titleLineH / 2, maxTextW);
			cursorY += titleLineH;
		}
		if (subLines.length) {
			cursorY += subGap;
			ctx.font = subFont;
			ctx.fillStyle = hexWithAlpha(text, .78);
			for (const line of subLines) {
				ctx.fillText(line, leftX, cursorY + subLineH / 2, maxTextW);
				cursorY += subLineH;
			}
		}
		ctx.restore();
		return;
	}
	const isOutro = card.layout === "outro";
	const centerX = w / 2;
	const maxTextW = Math.round(w * .78);
	const logoSize = logo ? fitLogoSize(logo, Math.round(w * .18), Math.round(h * (isOutro ? .1 : .085))) : void 0;
	const badgeSize = Math.max(13, Math.round(h * .022));
	const badgeFont = brandingFontCss(font, 700, badgeSize);
	const titleSize = Math.max(30, Math.round(h * (isOutro ? .064 : .076)));
	const titleFont = brandingFontCss(font, 700, titleSize);
	const subSize = Math.max(16, Math.round(h * .032));
	const subFont = brandingFontCss(font, 400, subSize);
	const titleLines = wrapTextLines(card.title, maxTextW, titleFont, measure, 3);
	const subLines = card.subtitle ? wrapTextLines(card.subtitle, maxTextW, subFont, measure, 3) : [];
	const titleLineH = Math.round(titleSize * 1.18);
	const subLineH = Math.round(subSize * 1.42);
	const logoGap = logoSize ? Math.round(h * .038) : 0;
	const badgeH = card.badge ? Math.round(badgeSize * 1.85) : 0;
	const badgeGap = card.badge ? Math.round(h * .028) : 0;
	const dividerGap = Math.round(h * .032);
	const dividerH = Math.max(3, Math.round(h * .005));
	const subGap = subLines.length ? Math.round(h * .03) : 0;
	const totalH = (logoSize ? logoSize.height + logoGap : 0) + (card.badge ? badgeH + badgeGap : 0) + titleLines.length * titleLineH + dividerGap + dividerH + (subLines.length ? subGap + subLines.length * subLineH : 0);
	let cursorY = Math.round((h - totalH) / 2);
	if (logo && logoSize) {
		ctx.drawImage(logo, centerX - logoSize.width / 2, cursorY, logoSize.width, logoSize.height);
		cursorY += logoSize.height + logoGap;
	}
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	if (card.badge) {
		const badgePadX = Math.round(h * .018);
		const badgeMaxTextW = Math.max(1, maxTextW - badgePadX * 2);
		const badgeText = truncateText(card.badge, badgeMaxTextW, badgeFont, measure);
		const badgeW = Math.min(maxTextW, Math.round(measure(badgeFont, badgeText) + badgePadX * 2));
		traceRoundedRect(ctx, {
			x: Math.round(centerX - badgeW / 2),
			y: cursorY,
			width: badgeW,
			height: badgeH
		}, Math.round(badgeH / 2));
		ctx.fillStyle = hexWithAlpha(accent, .16);
		ctx.fill();
		ctx.strokeStyle = hexWithAlpha(accent, .5);
		ctx.lineWidth = Math.max(1, Math.round(h * .0016));
		ctx.stroke();
		ctx.font = badgeFont;
		ctx.fillStyle = accent;
		ctx.fillText(badgeText, centerX, cursorY + badgeH / 2 + 1, badgeMaxTextW);
		cursorY += badgeH + badgeGap;
	}
	ctx.font = titleFont;
	ctx.fillStyle = text;
	for (const line of titleLines) {
		ctx.fillText(line, centerX, cursorY + titleLineH / 2, maxTextW);
		cursorY += titleLineH;
	}
	cursorY += dividerGap;
	const dividerW = Math.round(w * (isOutro ? .12 : .08));
	traceRoundedRect(ctx, {
		x: Math.round(centerX - dividerW / 2),
		y: cursorY,
		width: dividerW,
		height: dividerH
	}, dividerH / 2);
	ctx.fillStyle = accent;
	ctx.fill();
	cursorY += dividerH;
	if (subLines.length) {
		cursorY += subGap;
		ctx.font = subFont;
		ctx.fillStyle = hexWithAlpha(text, .8);
		for (const line of subLines) {
			ctx.fillText(line, centerX, cursorY + subLineH / 2, maxTextW);
			cursorY += subLineH;
		}
	}
	ctx.restore();
}
// runtime/browser-stage.js
const INLINE_FLOW_DISPLAY = /* @__PURE__ */ new Set([
	"inline",
	"contents",
	"ruby",
	"ruby-base",
	"ruby-text",
	"ruby-base-container",
	"ruby-text-container"
]);
const ATOMIC_INLINE_DISPLAY = /* @__PURE__ */ new Set([
	"inline-block",
	"inline-flex",
	"inline-grid",
	"inline-table"
]);
const SKIPPED_TEXT_TAGS = /* @__PURE__ */ new Set([
	"SCRIPT",
	"STYLE",
	"NOSCRIPT",
	"TEMPLATE",
	"DEFS",
	"MARKER",
	"CLIPPATH",
	"MASK",
	"PATTERN",
	"LINEARGRADIENT",
	"RADIALGRADIENT",
	"FILTER",
	"TITLE",
	"DESC",
	"METADATA"
]);
function parentElementOrHost(element) {
	if (element.parentElement) return element.parentElement;
	const root = element.getRootNode();
	return root instanceof ShadowRoot ? root.host : null;
}
function queryAllDeep(root, selector) {
	const results = [];
	const seen = /* @__PURE__ */ new Set();
	const collect = (scope) => {
		for (const match of scope.querySelectorAll(selector)) if (!seen.has(match)) {
			seen.add(match);
			results.push(match);
		}
		for (const el of scope.querySelectorAll("*")) if (el.shadowRoot) collect(el.shadowRoot);
	};
	collect(root);
	return results;
}
function computedStyle(element) {
	return (element.ownerDocument?.defaultView ?? globalThis).getComputedStyle(element);
}
function isElementVisible(element) {
	const style = computedStyle(element);
	if (style.display === "none" || style.visibility !== "visible" || Number(style.opacity) === 0) return false;
	if (style.display === "contents") {
		const parent = parentElementOrHost(element);
		return parent ? isElementVisible(parent) : true;
	}
	if (typeof element.checkVisibility === "function") return element.checkVisibility({
		opacityProperty: true,
		visibilityProperty: true
	});
	return true;
}
const SMALL_KANA_MAP = {
	ぁ: "あ",
	ぃ: "い",
	ぅ: "う",
	ぇ: "え",
	ぉ: "お",
	っ: "つ",
	ゃ: "や",
	ゅ: "ゆ",
	ょ: "よ",
	ゎ: "わ",
	ゕ: "か",
	ゖ: "け",
	ァ: "ア",
	ィ: "イ",
	ゥ: "ウ",
	ェ: "エ",
	ォ: "オ",
	ッ: "ツ",
	ャ: "ヤ",
	ュ: "ユ",
	ョ: "ヨ",
	ヮ: "ワ",
	ヵ: "カ",
	ヶ: "ケ",
	ｧ: "ｱ",
	ｨ: "ｲ",
	ｩ: "ｳ",
	ｪ: "ｴ",
	ｫ: "ｵ",
	ｯ: "ﾂ",
	ｬ: "ﾔ",
	ｭ: "ﾕ",
	ｮ: "ﾖ"
};
function effectiveLang(element) {
	for (let el = element; el; el = el.parentElement) {
		const lang = el.getAttribute("lang") || el.getAttribute("xml:lang");
		if (lang) return lang;
	}
}
function parseTextTransform(textTransform, element) {
	if (!textTransform || textTransform === "none") return {
		caseMode: "none",
		fullWidth: false,
		fullSizeKana: false,
		lang: void 0
	};
	const tokens = new Set(textTransform.trim().split(/\s+/));
	const caseMode = tokens.has("uppercase") ? "uppercase" : tokens.has("lowercase") ? "lowercase" : tokens.has("capitalize") ? "capitalize" : "none";
	return {
		caseMode,
		fullWidth: tokens.has("full-width"),
		fullSizeKana: tokens.has("full-size-kana"),
		lang: caseMode !== "none" ? effectiveLang(element) : void 0
	};
}
function caseString(value, mode, lang) {
	if (mode === "uppercase") try {
		return lang ? value.toLocaleUpperCase(lang) : value.toUpperCase();
	} catch {
		return value.toUpperCase();
	}
	try {
		return lang ? value.toLocaleLowerCase(lang) : value.toLowerCase();
	} catch {
		return value.toLowerCase();
	}
}
function graphemeSegmenter(lang) {
	try {
		return new Intl.Segmenter(lang || void 0, { granularity: "grapheme" });
	} catch {
		return new Intl.Segmenter(void 0, { granularity: "grapheme" });
	}
}
function wordStartOffsets(fullRaw, lang) {
	let segmenter;
	try {
		segmenter = new Intl.Segmenter(lang || void 0, { granularity: "word" });
	} catch {
		segmenter = new Intl.Segmenter(void 0, { granularity: "word" });
	}
	const starts = /* @__PURE__ */ new Set();
	for (const seg of segmenter.segment(fullRaw)) if (seg.isWordLike) starts.add(seg.index);
	return starts;
}
function extractNormalizedText(root) {
	let text = "";
	const map = [];
	let lastNode;
	let lastOffset = 0;
	let currentRunRaw = "";
	let currentRunMap = [];
	function flushRun() {
		if (!currentRunRaw) return;
		const fullRaw = currentRunRaw;
		const sourceMap = currentRunMap;
		currentRunRaw = "";
		currentRunMap = [];
		const casedCache = /* @__PURE__ */ new Map();
		const wordStartsCache = /* @__PURE__ */ new Map();
		const getCasedFull = (mode, lang) => {
			const key = `${mode}\0${lang ?? ""}`;
			let cached = casedCache.get(key);
			if (cached === void 0) {
				cached = caseString(fullRaw, mode, lang);
				casedCache.set(key, cached);
			}
			return cached;
		};
		const getWordStarts = (lang) => {
			const key = lang ?? "";
			let cached = wordStartsCache.get(key);
			if (!cached) {
				cached = wordStartOffsets(fullRaw, lang);
				wordStartsCache.set(key, cached);
			}
			return cached;
		};
		const casedBoundary = (pos, fullCased, mode, lang) => {
			if (pos <= 0) return 0;
			if (pos >= fullRaw.length) return fullCased.length;
			if (fullCased.length === fullRaw.length) return pos;
			return caseString(fullRaw.slice(0, pos) + (/^\p{L}/u.test(fullRaw.slice(pos)) ? "a" : " "), mode, lang).length - 1;
		};
		for (const g of graphemeSegmenter(sourceMap[0].style.lang).segment(fullRaw)) {
			const gStart = g.index;
			const gEnd = g.index + g.segment.length;
			const startSrc = sourceMap[gStart];
			const endSrc = sourceMap[gEnd - 1];
			const { caseMode, fullWidth, fullSizeKana, lang } = startSrc.style;
			let rendered = g.segment;
			if (caseMode === "uppercase" || caseMode === "lowercase") {
				const fullCased = getCasedFull(caseMode, lang);
				rendered = fullCased.slice(casedBoundary(gStart, fullCased, caseMode, lang), casedBoundary(gEnd, fullCased, caseMode, lang));
			} else if (caseMode === "capitalize" && getWordStarts(lang).has(gStart) && /^\p{L}/u.test(rendered)) {
				const firstLen = rendered.codePointAt(0) > 65535 ? 2 : 1;
				rendered = caseString(rendered.slice(0, firstLen), "uppercase", lang) + rendered.slice(firstLen);
			}
			if (fullSizeKana) {
				let kanaOut = "";
				for (const ch of rendered) kanaOut += SMALL_KANA_MAP[ch] ?? ch;
				rendered = kanaOut;
			}
			if (fullWidth) {
				let fwOut = "";
				for (const ch of rendered) {
					const cp = ch.codePointAt(0);
					if (cp === 32) fwOut += "　";
					else if (cp >= 33 && cp <= 126) fwOut += String.fromCodePoint(cp + 65248);
					else fwOut += ch;
				}
				rendered = fwOut;
			}
			if (/^\s+$/.test(rendered)) {
				if (text.length > 0) {
					if (text[text.length - 1] !== " ") {
						text += " ";
						map.push({
							startNode: startSrc.node,
							startOffset: startSrc.offset,
							endNode: endSrc.node,
							endOffset: endSrc.offset + 1
						});
					} else {
						const prev = map[map.length - 1];
						prev.endNode = endSrc.node;
						prev.endOffset = endSrc.offset + 1;
					}
				}
			} else for (let u = 0; u < rendered.length; u++) {
				text += rendered[u];
				map.push({
					startNode: startSrc.node,
					startOffset: startSrc.offset,
					endNode: endSrc.node,
					endOffset: endSrc.offset + 1
				});
			}
		}
	}
	function pushSeparator() {
		flushRun();
		if (lastNode && text.length > 0 && text[text.length - 1] !== " ") {
			text += " ";
			map.push({
				startNode: lastNode,
				startOffset: lastOffset,
				endNode: lastNode,
				endOffset: lastOffset
			});
		}
	}
	function walk(node) {
		if (node.nodeType === Node.TEXT_NODE) {
			const textNode = node;
			const data = textNode.data;
			if (!data) return;
			const parent = textNode.parentElement;
			if (!parent || !isElementVisible(parent)) return;
			const style = parseTextTransform(computedStyle(parent).textTransform, parent);
			currentRunRaw += data;
			for (let i = 0; i < data.length; i++) currentRunMap.push({
				node: textNode,
				offset: i,
				style
			});
			lastNode = textNode;
			lastOffset = data.length;
			return;
		}
		if (node.nodeType !== Node.ELEMENT_NODE) return;
		const el = node;
		const upperTag = el.tagName.toUpperCase();
		if (SKIPPED_TEXT_TAGS.has(upperTag)) return;
		if (!isElementVisible(el)) return;
		if (upperTag === "BR") {
			pushSeparator();
			return;
		}
		const isSvgTextBlock = el.namespaceURI === "http://www.w3.org/2000/svg" && (upperTag === "TEXT" || upperTag === "TSPAN" && (el.hasAttribute("x") || el.hasAttribute("y") || el.hasAttribute("dy")));
		const style = computedStyle(el);
		const display = style.display;
		const breaksFlow = isSvgTextBlock || !INLINE_FLOW_DISPLAY.has(display) && !ATOMIC_INLINE_DISPLAY.has(display);
		const atomicPadLeft = ATOMIC_INLINE_DISPLAY.has(display) && parseFloat(style.marginLeft) + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) > .5;
		const atomicPadRight = ATOMIC_INLINE_DISPLAY.has(display) && parseFloat(style.marginRight) + parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight) > .5;
		if (breaksFlow || atomicPadLeft) pushSeparator();
		if (el.shadowRoot) for (let child = el.shadowRoot.firstChild; child; child = child.nextSibling) walk(child);
		for (let child = el.firstChild; child; child = child.nextSibling) walk(child);
		if (breaksFlow || atomicPadRight) pushSeparator();
	}
	walk(root);
	flushRun();
	if (text.endsWith(" ")) {
		text = text.slice(0, -1);
		map.pop();
	}
	return {
		text,
		map
	};
}
function measureHtmlDeckRequests(doc, adapter, index, bundleViewport, requests) {
	const win = doc.defaultView;
	const vw = win?.innerWidth || doc.documentElement?.clientWidth || bundleViewport.width;
	const vh = win?.innerHeight || doc.documentElement?.clientHeight || bundleViewport.height;
	if (vw <= 0 || vh <= 0 || !doc.body) return [];
	let activeSlide = doc.body;
	let frameLeft = 0;
	let frameTop = 0;
	let frameWidth = vw;
	let frameHeight = vh;
	if (adapter === "slidev") {
		const slidevContent = doc.querySelector("#slide-container > #slide-content");
		activeSlide = slidevContent?.querySelector(`#slideshow > .slidev-page[data-slidev-no="${index}"]`) ?? doc.querySelector(`.slidev-page-${index}.slidev-layout, .slidev-page-${index} .slidev-layout, .slidev-page-${index}`) ?? doc.body;
		if (slidevContent) {
			const cr = slidevContent.getBoundingClientRect();
			if (cr.width > 0 && cr.height > 0) {
				frameLeft = cr.left;
				frameTop = cr.top;
				frameWidth = cr.width;
				frameHeight = cr.height;
			}
		}
	} else if (adapter === "marp") activeSlide = doc.querySelector(".marpit > svg[data-marpit-svg].sv-active, .marpit > section.sv-active") ?? doc.body;
	else activeSlide = doc.querySelector(".reveal .slides section.present:not(.stack)") ?? doc.body;
	const contentRect = {
		x: frameLeft / vw * bundleViewport.width,
		y: frameTop / vh * bundleViewport.height,
		width: frameWidth / vw * bundleViewport.width,
		height: frameHeight / vh * bundleViewport.height
	};
	const toNorm = (rect) => ({
		x: (rect.left - frameLeft) / frameWidth,
		y: (rect.top - frameTop) / frameHeight,
		width: rect.width / frameWidth,
		height: rect.height / frameHeight
	});
	const results = [];
	for (const req of requests) {
		const t = req.target;
		const fragments = [];
		if (t.type === "slide") fragments.push({
			x: 0,
			y: 0,
			width: 1,
			height: 1
		});
		else if (t.type === "region") fragments.push({
			x: t.x,
			y: t.y,
			width: t.width,
			height: t.height
		});
		else if (t.type === "element") try {
			const matches = queryAllDeep(activeSlide, t.selector);
			const el = matches[(t.occurrence ?? 1) - 1] ?? matches[0];
			if (el) {
				const r = el.getBoundingClientRect();
				if (r.width > 0 && r.height > 0) fragments.push(toNorm(r));
			}
		} catch {}
		else if (t.type === "text") {
			const containerSelector = typeof t.container === "string" ? t.container : t.container?.type === "element" ? t.container.selector : "";
			const containerOccurrence = typeof t.container === "object" && t.container?.type === "element" ? t.container.occurrence ?? 1 : 1;
			let root = activeSlide;
			if (containerSelector) try {
				const containerMatches = queryAllDeep(activeSlide, containerSelector);
				root = containerMatches[containerOccurrence - 1] ?? containerMatches[0] ?? activeSlide;
			} catch {
				root = activeSlide;
			}
			const needle = String(t.text || "").trim().replace(/\s+/g, " ");
			if (needle) {
				const { text: norm, map } = extractNormalizedText(root);
				const matches = [];
				let pos = norm.indexOf(needle);
				while (pos >= 0) {
					matches.push(pos);
					pos = norm.indexOf(needle, pos + 1);
				}
				const matchPos = matches[(t.occurrence ?? 1) - 1];
				if (matchPos !== void 0) {
					let startIdx = matchPos + (t.slice?.start ?? 0);
					let endIdx = matchPos + (t.slice?.end ?? needle.length);
					while (startIdx < endIdx && norm[startIdx] === " ") startIdx++;
					while (endIdx > startIdx && norm[endIdx - 1] === " ") endIdx--;
					if (startIdx < endIdx && endIdx <= map.length) {
						const runs = [];
						const addNodeSlice = (node, start, end) => {
							if (start >= end) return;
							const prev = runs[runs.length - 1];
							if (prev && prev.node === node && end >= prev.end) prev.end = Math.max(prev.end, end);
							else runs.push({
								node,
								start,
								end
							});
						};
						for (let i = startIdx; i < endIdx; i++) {
							const span = map[i];
							if (span.startNode === span.endNode) addNodeSlice(span.startNode, span.startOffset, span.endOffset);
							else if (norm[i] !== " ") {
								addNodeSlice(span.startNode, span.startOffset, span.startNode.data.length);
								addNodeSlice(span.endNode, 0, span.endOffset);
							}
						}
						const range = doc.createRange();
						for (const run of runs) {
							range.setStart(run.node, run.start);
							range.setEnd(run.node, run.end);
							for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) fragments.push(toNorm(r));
						}
					}
				}
			}
		}
		if (fragments.length) results.push({
			key: req.key,
			target: req.target,
			scene: req.scene,
			slide: req.slide,
			visit: req.visit,
			click: req.click,
			start_ms: req.start_ms,
			end_ms: req.end_ms,
			observed_start_ms: req.start_ms,
			observed_end_ms: req.end_ms,
			viewport: bundleViewport,
			content: contentRect,
			fragments,
			samples: 1
		});
	}
	return results;
}
// runtime/companion-ui.js
function createThumbnail(host) {
	let frame;
	let next;
	let ready = false;
	let retriedKey = "";
	const scale = () => {
		if (frame && next) frame.style.transform = `scale(${host.clientWidth / next.width})`;
	};
	const observer = new ResizeObserver(scale);
	observer.observe(host);
	const send = () => {
		if (!frame || !next || !ready) return;
		frame.contentWindow?.postMessage(next.message, new URL(next.url, location.href).origin);
	};
	const receive = (event) => {
		if (!next || !frame || event.source !== frame.contentWindow || event.origin !== new URL(next.url, location.href).origin) return;
		const data = event.data;
		if (data?.type === "slidevideo-preview-state") {
			if (data.status === "ready" && !ready) {
				ready = true;
				if (data.elapsedMs !== next.message.positionMs) send();
			}
			if (["ready", "paused"].includes(data.status) && data.elapsedMs === next.message.positionMs) host.hidden = false;
		}
		if (data?.type === "slidevideo-html-deck-step-applied") {
			const targetKey = `${next.message.index}:${next.message.click}`;
			if (data.index === next.message.index && data.click === next.message.click) {
				retriedKey = "";
				host.hidden = false;
			} else if (retriedKey !== targetKey) {
				retriedKey = targetKey;
				send();
			}
		}
	};
	window.addEventListener("message", receive);
	return {
		show(source) {
			host.hidden = true;
			if (!source || typeof source === "string" || source instanceof HTMLCanvasElement) {
				next = frame = void 0;
				host.style.aspectRatio = "";
				host.replaceChildren();
				if (!source) return;
				if (typeof source === "string") {
					const image = new Image();
					image.alt = "";
					image.onload = () => {
						if (host.contains(image)) host.hidden = false;
					};
					image.src = source;
					host.append(image);
				} else {
					host.append(source);
					host.hidden = false;
				}
				return;
			}
			next = source;
			retriedKey = "";
			if (frame?.src === source.url) return send();
			ready = false;
			frame = document.createElement("iframe");
			frame.tabIndex = -1;
			frame.inert = true;
			frame.sandbox.add("allow-scripts", "allow-same-origin");
			frame.allow = "autoplay 'none'; microphone 'none'; camera 'none'";
			frame.referrerPolicy = source.message.type === "slidevideo-preview" ? "origin" : "no-referrer";
			frame.style.cssText = `width:${source.width}px;height:${source.height}px;border:0;transform-origin:top left`;
			frame.onload = () => {
				if (source.message.type === "slidevideo-html-deck-step") {
					ready = true;
					send();
				}
			};
			frame.src = source.url;
			host.style.aspectRatio = source.width + " / " + source.height;
			host.replaceChildren(frame);
			scale();
		},
		dispose() {
			observer.disconnect();
			window.removeEventListener("message", receive);
			host.replaceChildren();
		}
	};
}
const STYLE_ID = "slidevideo-companion-ui-styles";
const COMPANION_UI_CSS = `
.svc-scrub {
  position: relative;
  width: 100%;
  height: 28px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  border-radius: 4px;
}
.svc-scrub[aria-disabled="true"] {
  opacity: 0.42;
  cursor: default;
  pointer-events: none;
}
.svc-scrub-segs {
  position: relative;
  display: flex;
  align-items: center;
  gap: 3px;
  width: 100%;
  height: 6px;
  transition: height 0.12s ease;
}
.svc-scrub:hover .svc-scrub-segs,
.svc-scrub:focus-visible .svc-scrub-segs,
.svc-scrub.dragging .svc-scrub-segs {
  height: 8px;
}
.svc-scrub-seg {
  position: relative;
  height: 100%;
  background: rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  overflow: hidden;
  min-width: 0;
  flex-shrink: 1;
}
.svc-scrub-seg.active {
  background: rgba(148, 163, 184, 0.42);
}
.svc-scrub-fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0%;
  background: var(--svc-accent, #adedd6);
  border-radius: 999px;
  pointer-events: none;
}
.svc-scrub-thumb {
  position: absolute;
  top: 50%;
  left: 0%;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--svc-accent, #adedd6);
  border: 2px solid #0f172a;
  transform: translate(-50%, -50%);
  pointer-events: none;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
  transition: transform 0.12s ease;
}
.svc-scrub:hover .svc-scrub-thumb,
.svc-scrub.dragging .svc-scrub-thumb {
  transform: translate(-50%, -50%) scale(1.2);
}
.svc-scrub-tip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  transform: translateX(-50%);
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.96);
  border: 1px solid rgba(148, 163, 184, 0.32);
  color: #f8fafc;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
  display: none;
  z-index: 20;
  gap: 6px;
  align-items: center;
}
.svc-scrub-tip.visible {
  display: grid;
  grid-template-columns: minmax(0,1fr) auto auto;
  width: min(280px, 94vw);
}
.svc-scrub-tip span:first-of-type { overflow:hidden; text-overflow:ellipsis }
.svc-thumbnail { position:relative; width:160px; grid-column:1/-1; justify-self:center; overflow:hidden; max-height:32dvh }
/* The deck needs a laid-out frame to complete navigation before it can acknowledge the step. */
.svc-thumbnail[hidden]:has(iframe) { display:block; position:absolute; opacity:0 }
.svc-thumbnail iframe { display:block; pointer-events:none; position:absolute; top:0; left:0 }
.svc-chapter-head.svc-chapter-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
}
.svc-chapter-grid .svc-chapter-title { white-space: normal; overflow-wrap: anywhere; line-height: 1.4 }
.svc-chapter-grid .svc-chapter-time { font-size: 13px }
.svc-chapter-grid .svc-thumbnail {
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: none;
  border-radius: 6px;
  background: #8494ae1c;
}
/* Keep touch hit testing on the chapter button above embedded slide documents. */
.svc-chapter-grid .svc-thumbnail::after { content:""; position:absolute; inset:0; z-index:1 }
.svc-chapter-grid .svc-thumbnail[hidden] { display:block; position:relative; opacity:1 }
.svc-chapter-grid .svc-thumbnail[hidden] > * { opacity:0 }
.svc-chapter-grid .svc-thumbnail img, .svc-chapter-grid .svc-thumbnail canvas { height:100%; object-fit:contain }
.svc-chapter:has(.svc-chapter-grid) { flex-shrink:0 }
.svc-chapter:has(.svc-chapter-grid:hover) { border-color:var(--svc-accent) }
.svc-thumbnail img, .svc-thumbnail canvas { display:block; width:100%; height:auto }
.svc-tip-kind {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(173, 237, 214, 0.16);
  color: var(--svc-accent, #adedd6);
}
.svc-tip-time {
  font-variant-numeric: tabular-nums;
  color: #94a3b8;
}

.svc-panel {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #121720;
  color: #e2e8f0;
  font: 13px/1.5 Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  position: relative;
}
.svc-head {
  flex: none;
  padding: 10px 12px 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.svc-head-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.svc-tabs {
  display: flex;
  min-width: 0;
  overflow-x: auto;
  gap: 4px;
}
.svc-tab {
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 7px;
  background: rgba(30, 41, 59, 0.65);
  color: #cbd5e1;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  padding: 4px clamp(4px, calc(10cqi - 33px), 8px);
  cursor: pointer;
}
@container (max-width: 365px) {
  .svc-head { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:5px }
  .svc-head-top { display:contents }
  .svc-tabs { grid-column:1/-1 }
  .svc-tab { flex:auto }
  .svc-close { grid-area:2/2 }
  .svc-search { grid-area:2/1; min-width:0 }
}
@container (max-width: 310px) {
  .svc-tabs { gap:2px }
  .svc-tab { padding-inline:2px; font-size:11px }
}
.svc-tab:hover {
  background: rgba(51, 65, 85, 0.85);
  color: #ffffff;
}
.svc-tab.active {
  background: rgba(173, 237, 214, 0.18);
  border-color: var(--svc-accent, #adedd6);
  color: #ffffff;
}
.svc-close {
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 6px;
  background: transparent;
  color: #94a3b8;
  font: inherit;
  font-size: 13px;
  padding: 3px 7px;
  cursor: pointer;
}
.svc-close:hover {
  background: rgba(51, 65, 85, 0.8);
  color: #ffffff;
}
.svc-search {
  width: 100%;
  padding: 6px 10px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(15, 23, 42, 0.85);
  color: #f8fafc;
  font: inherit;
  font-size: 12px;
}
.svc-search:focus {
  outline: 2px solid var(--svc-accent, #adedd6);
  outline-offset: 1px;
}
.svc-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.svc-empty {
  color: #94a3b8;
  font-size: 12px;
  text-align: center;
  padding: 20px 8px;
  margin: 0;
}
.svc-chapter {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  background: rgba(30, 41, 59, 0.35);
  border: 1px solid rgba(148, 163, 184, 0.14);
}
.svc-chapter.active {
  background: rgba(30, 41, 59, 0.72);
  border-color: rgba(173, 237, 214, 0.42);
}
.svc-chapter-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: #f8fafc;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.svc-chapter-num {
  flex: none;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--svc-accent, #adedd6);
  background: rgba(173, 237, 214, 0.14);
  padding: 1px 6px;
  border-radius: 5px;
}
.svc-chapter-title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.svc-chapter-kind {
  flex: none;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #94a3b8;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.14);
}
.svc-chapter-time {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: #94a3b8;
}
.svc-chapter-prog {
  height: 3px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.2);
  overflow: hidden;
}
.svc-chapter-prog-fill {
  height: 100%;
  width: 0%;
  background: var(--svc-accent, #adedd6);
}
.svc-para {
  margin: 0;
  line-height: 1.65;
  color: #94a3b8;
  font-size: 13px;
  border-radius: 4px;
}
.svc-para:focus-visible {
  outline: 2px solid var(--svc-accent, #adedd6);
  outline-offset: 2px;
}
.svc-approx {
  display: inline-block;
  margin-right: 6px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  padding: 0 5px;
  border-radius: 4px;
  background: rgba(251, 191, 36, 0.16);
  color: #fcd34d;
  vertical-align: middle;
}
.svc-word {
  display: inline;
  padding: 1px 2px;
  border-radius: 4px;
  cursor: pointer;
  transition: background-color 0.08s ease, color 0.08s ease;
}
.svc-word:hover {
  background: rgba(148, 163, 184, 0.2);
  color: #ffffff;
}
.svc-word-past {
  color: #e2e8f0;
}
.svc-word-active {
  background: rgba(173, 237, 214, 0.26);
  color: #ffffff;
  font-weight: 600;
}
.svc-word-future {
  color: #94a3b8;
}
.svc-res-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.svc-snippet {
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: #0b0f19;
  overflow: hidden;
}
.svc-snippet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  background: rgba(30, 41, 59, 0.8);
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}
.svc-snippet-label {
  font-size: 11px;
  font-weight: 600;
  color: #cbd5e1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.svc-snippet-lang {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(173, 237, 214, 0.16);
  color: var(--svc-accent, #adedd6);
}
.svc-copy-btn {
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.9);
  color: #f8fafc;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  cursor: pointer;
}
.svc-copy-btn:hover {
  background: rgba(51, 65, 85, 0.95);
}
.svc-copy-btn.copied {
  border-color: var(--svc-accent, #adedd6);
  color: var(--svc-accent, #adedd6);
}
.svc-snippet-code {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  font: 12px/1.45 "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #e2e8f0;
  white-space: pre;
}
.svc-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.72);
  color: #f8fafc;
  text-decoration: none;
  font-size: 12px;
}
.svc-link:hover {
  border-color: var(--svc-accent, #adedd6);
  background: rgba(30, 41, 59, 0.9);
}
.svc-link-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.svc-link-label {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.svc-link-host {
  font-size: 11px;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.svc-link-ext {
  flex: none;
  color: var(--svc-accent, #adedd6);
  font-size: 12px;
}
.svc-follow-btn {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--svc-accent, #adedd6);
  background: rgba(15, 23, 42, 0.96);
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  display: none;
  z-index: 5;
}
.svc-follow-btn.visible {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
`;
function ensureCompanionStyles() {
	if (typeof document === "undefined") return;
	if (document.getElementById(STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = COMPANION_UI_CSS;
	document.head.append(style);
}
function formatChapterTime(ms) {
	const totalSeconds = Math.max(0, Math.floor(ms / 1e3));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor(totalSeconds % 3600 / 60);
	const seconds = totalSeconds % 60;
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
function chapterKindLabel(kind) {
	switch (kind) {
		case "slide": return "Slide";
		case "flow": return "App Flow";
		case "diagram": return "Diagram";
		case "card": return "Card";
		case "media": return "Video";
	}
}
function activeChapterAt(chapters, timeMs) {
	if (!chapters.length) return void 0;
	for (let i = chapters.length - 1; i >= 0; i--) {
		const ch = chapters[i];
		if (timeMs >= ch.start_ms && timeMs <= ch.end_ms) return ch;
	}
	return chapters[0];
}
function safeHref(raw) {
	const value = raw.trim();
	if (!value || value.startsWith("#") || value.startsWith("//")) return void 0;
	if (/^(?:\/(?!\/)|\.\/|\.\.\/)/.test(value)) return value;
	try {
		const parsed = new URL(value);
		if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") return parsed.toString();
	} catch {}
}
function hostSummary(url) {
	try {
		const parsed = new URL(url);
		if (parsed.protocol === "mailto:") return parsed.pathname;
		return parsed.hostname + (parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "");
	} catch {
		return url;
	}
}
async function copyToClipboard(text) {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {}
	try {
		const area = document.createElement("textarea");
		area.value = text;
		area.style.position = "fixed";
		area.style.opacity = "0";
		document.body.append(area);
		area.select();
		const ok = document.execCommand("copy");
		area.remove();
		return ok;
	} catch {
		return false;
	}
}
function createSegmentedScrubber(container, options) {
	ensureCompanionStyles();
	const durationMs = Math.max(1, options.durationMs);
	const chapters = options.chapters.length ? [...options.chapters] : [{
		id: "presentation",
		index: 1,
		title: "Video",
		kind: "slide",
		start_ms: 0,
		end_ms: durationMs,
		transcript: [],
		links: [],
		snippets: []
	}];
	const root = document.createElement("div");
	root.className = "svc-scrub";
	root.setAttribute("role", "slider");
	root.tabIndex = 0;
	root.setAttribute("aria-label", "Playback timeline");
	root.setAttribute("aria-valuemin", "0");
	root.setAttribute("aria-valuemax", String(Math.round(durationMs)));
	root.setAttribute("aria-valuenow", "0");
	root.setAttribute("aria-valuetext", `0:00 of ${formatChapterTime(durationMs)}`);
	const segsWrap = document.createElement("div");
	segsWrap.className = "svc-scrub-segs";
	segsWrap.style.gap = chapters.length > 60 ? "0px" : chapters.length > 20 ? "1px" : "3px";
	const segEls = [];
	for (const ch of chapters) {
		const span = Math.max(1, ch.end_ms - ch.start_ms);
		const seg = document.createElement("div");
		seg.className = "svc-scrub-seg";
		seg.style.flexGrow = String(span);
		seg.style.flexBasis = "0";
		const fill = document.createElement("div");
		fill.className = "svc-scrub-fill";
		seg.append(fill);
		segsWrap.append(seg);
		segEls.push({
			chapter: ch,
			seg,
			fill
		});
	}
	const thumb = document.createElement("div");
	thumb.className = "svc-scrub-thumb";
	const tip = document.createElement("div");
	tip.className = "svc-scrub-tip";
	const tipTitle = document.createElement("span");
	const tipKind = document.createElement("span");
	tipKind.className = "svc-tip-kind";
	const tipTime = document.createElement("span");
	tipTime.className = "svc-tip-time";
	const image = document.createElement("div");
	image.className = "svc-thumbnail";
	image.hidden = true;
	image.setAttribute("aria-hidden", "true");
	const preview = createThumbnail(image);
	let previewChapter;
	tip.append(image, tipTitle, tipKind, tipTime);
	root.append(segsWrap, thumb, tip);
	container.replaceChildren(root);
	let disabled = false;
	let dragging = false;
	let currentElapsed = 0;
	let lastSeekSent = 0;
	const msFromClientX = (clientX) => {
		const rect = root.getBoundingClientRect();
		const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
		return Math.round(ratio * durationMs);
	};
	const showTooltip = (clientX) => {
		const rect = root.getBoundingClientRect();
		if (rect.width <= 0) return;
		const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
		const ms = Math.round(ratio * durationMs);
		const ch = activeChapterAt(chapters, ms);
		if (previewChapter !== ch) {
			previewChapter = ch;
			preview.show(ch && options.thumbnail?.(ch));
		}
		if (ch) {
			tipTitle.textContent = `${String(ch.index).padStart(2, "0")} · ${ch.title}`;
			tipKind.textContent = chapterKindLabel(ch.kind);
		} else {
			tipTitle.textContent = "";
			tipKind.textContent = "";
		}
		tipTime.textContent = formatChapterTime(ms);
		tip.classList.add("visible");
		const half = tip.offsetWidth / 2;
		tip.style.left = `${Math.max(half, Math.min(rect.width - half, ratio * rect.width))}px`;
	};
	const hideTooltip = () => {
		if (!dragging) tip.classList.remove("visible");
	};
	const update = (elapsedMs) => {
		const clamped = Math.max(0, Math.min(durationMs, elapsedMs));
		currentElapsed = clamped;
		const pct = clamped / durationMs * 100;
		thumb.style.left = `${pct}%`;
		root.setAttribute("aria-valuenow", String(Math.round(clamped)));
		root.setAttribute("aria-valuetext", `${formatChapterTime(clamped)} of ${formatChapterTime(durationMs)}`);
		const active = activeChapterAt(chapters, clamped);
		for (const item of segEls) {
			const span = Math.max(1, item.chapter.end_ms - item.chapter.start_ms);
			const localPct = clamped <= item.chapter.start_ms ? 0 : clamped >= item.chapter.end_ms ? 100 : (clamped - item.chapter.start_ms) / span * 100;
			item.fill.style.width = `${localPct}%`;
			item.seg.classList.toggle("active", active?.id === item.chapter.id);
		}
	};
	const onPointerDown = (event) => {
		if (disabled || event.button !== 0) return;
		dragging = true;
		root.classList.add("dragging");
		root.setPointerCapture(event.pointerId);
		const target = msFromClientX(event.clientX);
		update(target);
		showTooltip(event.clientX);
		lastSeekSent = performance.now();
		options.onSeek(target);
	};
	const onPointerMove = (event) => {
		if (disabled) return;
		showTooltip(event.clientX);
		if (!dragging) return;
		const target = msFromClientX(event.clientX);
		update(target);
		if (performance.now() - lastSeekSent >= 60) {
			lastSeekSent = performance.now();
			options.onSeek(target);
		}
	};
	const onPointerUp = (event) => {
		if (!dragging) return;
		dragging = false;
		root.classList.remove("dragging");
		if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
		if (event.type === "pointercancel") return hideTooltip();
		const target = msFromClientX(event.clientX);
		update(target);
		options.onSeek(target);
		hideTooltip();
	};
	const onKeyDown = (event) => {
		if (disabled) return;
		const step = event.shiftKey ? 5e3 : 1e3;
		let target;
		if (event.key === "ArrowLeft") target = Math.max(0, currentElapsed - step);
		else if (event.key === "ArrowRight") target = Math.min(durationMs, currentElapsed + step);
		else if (event.key === "Home") target = 0;
		else if (event.key === "End") target = durationMs;
		else if (event.key === "[" || event.key === "]") {
			const active = activeChapterAt(chapters, currentElapsed);
			const idx = active ? chapters.findIndex((c) => c.id === active.id) : 0;
			const nextIdx = event.key === "[" ? Math.max(0, idx - 1) : Math.min(chapters.length - 1, idx + 1);
			target = chapters[nextIdx]?.start_ms;
		}
		if (target !== void 0) {
			event.preventDefault();
			event.stopPropagation();
			update(target);
			options.onSeek(target);
		}
	};
	root.addEventListener("pointerdown", onPointerDown);
	root.addEventListener("pointermove", onPointerMove);
	root.addEventListener("pointerup", onPointerUp);
	root.addEventListener("pointercancel", onPointerUp);
	root.addEventListener("pointerleave", hideTooltip);
	root.addEventListener("keydown", onKeyDown);
	return {
		update,
		setDisabled(next) {
			disabled = next;
			root.setAttribute("aria-disabled", String(next));
			if (next) hideTooltip();
		},
		dispose() {
			preview.dispose();
			root.removeEventListener("pointerdown", onPointerDown);
			root.removeEventListener("pointermove", onPointerMove);
			root.removeEventListener("pointerup", onPointerUp);
			root.removeEventListener("pointercancel", onPointerUp);
			root.removeEventListener("pointerleave", hideTooltip);
			root.removeEventListener("keydown", onKeyDown);
			root.remove();
		}
	};
}
function createCompanionPanel(container, options) {
	ensureCompanionStyles();
	const chapters = options.chapters;
	let activeTab = options.initialTab ?? "all";
	let query = "";
	let lastElapsedMs = 0;
	let followNarrator = true;
	let programmaticScrollUntil = 0;
	let lastScrolledWord;
	const totalSnippets = chapters.reduce((sum, ch) => sum + ch.snippets.length, 0);
	const totalLinks = chapters.reduce((sum, ch) => sum + ch.links.length, 0);
	const root = document.createElement("aside");
	root.className = "svc-panel";
	root.setAttribute("aria-label", "Video companion panel");
	const head = document.createElement("div");
	head.className = "svc-head";
	const headTop = document.createElement("div");
	headTop.className = "svc-head-top";
	const tabsEl = document.createElement("div");
	tabsEl.className = "svc-tabs";
	tabsEl.setAttribute("role", "tablist");
	const tabSpecs = [
		{
			id: "all",
			label: "Transcript"
		},
		{
			id: "chapters",
			label: `Chapters (${chapters.length})`
		},
		{
			id: "code",
			label: `Code (${totalSnippets})`
		},
		{
			id: "links",
			label: `Links (${totalLinks})`
		}
	];
	const tabButtons = /* @__PURE__ */ new Map();
	for (const spec of tabSpecs) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "svc-tab";
		btn.setAttribute("role", "tab");
		btn.textContent = spec.label;
		btn.addEventListener("click", () => setTab(spec.id));
		tabsEl.append(btn);
		tabButtons.set(spec.id, btn);
	}
	headTop.append(tabsEl);
	if (options.onClose) {
		const closeBtn = document.createElement("button");
		closeBtn.type = "button";
		closeBtn.className = "svc-close";
		closeBtn.setAttribute("aria-label", "Close companion panel");
		closeBtn.textContent = "✕";
		closeBtn.addEventListener("click", () => options.onClose?.());
		headTop.append(closeBtn);
	}
	const searchInput = document.createElement("input");
	searchInput.type = "search";
	searchInput.className = "svc-search";
	searchInput.placeholder = "Search transcript, commands, or links…";
	searchInput.setAttribute("aria-label", "Search transcript, commands, or links");
	head.append(headTop, searchInput);
	const body = document.createElement("div");
	body.className = "svc-body";
	const followBtn = document.createElement("button");
	followBtn.type = "button";
	followBtn.className = "svc-follow-btn";
	followBtn.textContent = "↓ Follow narrator";
	followBtn.addEventListener("click", () => {
		followNarrator = true;
		followBtn.classList.remove("visible");
		lastScrolledWord = void 0;
		syncPlayback(lastElapsedMs, true);
	});
	root.append(head, body, followBtn);
	container.replaceChildren(root);
	let wordNodes = [];
	let chapterNodes = [];
	const createSnippetCard = (chapter, snippet) => {
		const card = document.createElement("div");
		card.className = "svc-snippet";
		const sHead = document.createElement("div");
		sHead.className = "svc-snippet-head";
		const labelWrap = document.createElement("span");
		labelWrap.className = "svc-snippet-label";
		const langBadge = document.createElement("span");
		langBadge.className = "svc-snippet-lang";
		langBadge.textContent = snippet.kind === "terminal" ? snippet.language ? `>_ ${snippet.language}` : ">_ terminal" : snippet.language ?? "code";
		labelWrap.append(langBadge);
		if (snippet.label) {
			const labelText = document.createElement("span");
			labelText.textContent = snippet.label;
			labelWrap.append(labelText);
		}
		const copyBtn = document.createElement("button");
		copyBtn.type = "button";
		copyBtn.className = "svc-copy-btn";
		copyBtn.textContent = "Copy";
		let copyTimer = 0;
		copyBtn.addEventListener("click", () => {
			copyToClipboard(snippet.copy_text ?? snippet.code).then((ok) => {
				if (!ok) return;
				copyBtn.textContent = "✓ Copied";
				copyBtn.classList.add("copied");
				clearTimeout(copyTimer);
				copyTimer = window.setTimeout(() => {
					copyBtn.textContent = "Copy";
					copyBtn.classList.remove("copied");
				}, 1600);
				options.onCopy?.({
					sceneId: chapter.id,
					language: snippet.language,
					kind: snippet.kind
				});
			});
		});
		sHead.append(labelWrap, copyBtn);
		const pre = document.createElement("pre");
		pre.className = "svc-snippet-code";
		const codeEl = document.createElement("code");
		codeEl.textContent = snippet.code;
		pre.append(codeEl);
		card.append(sHead, pre);
		return card;
	};
	const createLinkCard = (chapter, link) => {
		const href = safeHref(link.url);
		if (!href) return void 0;
		const anchor = document.createElement("a");
		anchor.className = "svc-link";
		anchor.href = href;
		anchor.target = "_blank";
		anchor.rel = "noopener noreferrer";
		const main = document.createElement("span");
		main.className = "svc-link-main";
		const labelEl = document.createElement("span");
		labelEl.className = "svc-link-label";
		labelEl.textContent = link.label;
		const hostEl = document.createElement("span");
		hostEl.className = "svc-link-host";
		hostEl.textContent = hostSummary(href);
		main.append(labelEl, hostEl);
		const ext = document.createElement("span");
		ext.className = "svc-link-ext";
		ext.setAttribute("aria-hidden", "true");
		ext.textContent = "↗";
		anchor.append(main, ext);
		anchor.addEventListener("click", () => {
			options.onLinkClick?.({
				sceneId: chapter.id,
				url: href,
				label: link.label
			});
		});
		return anchor;
	};
	const createChapterHeader = (chapter) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "svc-chapter-head";
		const num = document.createElement("span");
		num.className = "svc-chapter-num";
		num.textContent = String(chapter.index).padStart(2, "0");
		const title = document.createElement("span");
		title.className = "svc-chapter-title";
		title.textContent = chapter.title;
		const kind = document.createElement("span");
		kind.className = "svc-chapter-kind";
		kind.textContent = chapterKindLabel(chapter.kind);
		const timeEl = document.createElement("span");
		timeEl.className = "svc-chapter-time";
		timeEl.textContent = formatChapterTime(chapter.start_ms);
		if (activeTab === "chapters") {
			btn.classList.add("svc-chapter-grid");
			btn.append(num, title, timeEl);
		} else btn.append(num, title, kind, timeEl);
		btn.addEventListener("click", () => options.onSeek(chapter.start_ms));
		return btn;
	};
	const matchesQuery = (text) => !query || text.toLowerCase().includes(query);
	const cards = /* @__PURE__ */ new Map();
	const previews = /* @__PURE__ */ new Map();
	const visible = new IntersectionObserver((entries) => {
		for (const { target, isIntersecting } of entries) {
			const chapter = cards.get(target);
			if (!chapter) continue;
			if (!isIntersecting) {
				previews.get(target)?.dispose();
				previews.delete(target);
				continue;
			}
			if (previews.has(target)) continue;
			const source = options.thumbnail?.(chapter);
			const image = target.querySelector(".svc-thumbnail");
			if (!source) {
				visible.unobserve(target);
				cards.delete(target);
				image.remove();
				continue;
			}
			const preview = createThumbnail(image);
			previews.set(target, preview);
			preview.show(source);
		}
	});
	const clearPreviews = () => {
		visible.disconnect();
		for (const preview of previews.values()) preview.dispose();
		previews.clear();
		cards.clear();
	};
	const renderContent = () => {
		clearPreviews();
		for (const [id, btn] of tabButtons) {
			const selected = id === activeTab;
			btn.classList.toggle("active", selected);
			btn.setAttribute("aria-selected", String(selected));
		}
		body.replaceChildren();
		wordNodes = [];
		chapterNodes = [];
		lastScrolledWord = void 0;
		if (activeTab === "chapters") {
			let count = 0;
			for (const ch of chapters) {
				if (!matchesQuery(`${ch.title} ${ch.id} ${chapterKindLabel(ch.kind)}`)) continue;
				count++;
				const card = document.createElement("div");
				card.className = "svc-chapter";
				const header = createChapterHeader(ch);
				if (options.thumbnail && ch.kind !== "media") {
					const image = document.createElement("span");
					image.className = "svc-thumbnail";
					image.setAttribute("aria-hidden", "true");
					image.hidden = true;
					header.prepend(image);
					cards.set(header, ch);
					visible.observe(header);
				}
				card.append(header);
				const prog = document.createElement("div");
				prog.className = "svc-chapter-prog";
				const progFill = document.createElement("div");
				progFill.className = "svc-chapter-prog-fill";
				prog.append(progFill);
				card.append(prog);
				body.append(card);
				chapterNodes.push({
					chapter: ch,
					card,
					progFill
				});
			}
			if (!count) {
				const empty = document.createElement("p");
				empty.className = "svc-empty";
				empty.textContent = "No matching chapters.";
				body.append(empty);
			}
		} else if (activeTab === "code") {
			let count = 0;
			for (const ch of chapters) {
				const matched = ch.snippets.filter((s) => matchesQuery(`${ch.title} ${s.label ?? ""} ${s.language ?? ""} ${s.code}`));
				if (!matched.length) continue;
				count += matched.length;
				const card = document.createElement("div");
				card.className = "svc-chapter";
				card.append(createChapterHeader(ch));
				const list = document.createElement("div");
				list.className = "svc-res-list";
				for (const snippet of matched) list.append(createSnippetCard(ch, snippet));
				card.append(list);
				body.append(card);
				chapterNodes.push({
					chapter: ch,
					card
				});
			}
			if (!count) {
				const empty = document.createElement("p");
				empty.className = "svc-empty";
				empty.textContent = query ? "No matching code or terminal commands." : "No code blocks or terminal commands in this video.";
				body.append(empty);
			}
		} else if (activeTab === "links") {
			let count = 0;
			for (const ch of chapters) {
				const matched = ch.links.filter((l) => matchesQuery(`${ch.title} ${l.label} ${l.url}`));
				if (!matched.length) continue;
				const card = document.createElement("div");
				card.className = "svc-chapter";
				card.append(createChapterHeader(ch));
				const list = document.createElement("div");
				list.className = "svc-res-list";
				for (const link of matched) {
					const node = createLinkCard(ch, link);
					if (node) {
						list.append(node);
						count++;
					}
				}
				if (list.childElementCount > 0) {
					card.append(list);
					body.append(card);
					chapterNodes.push({
						chapter: ch,
						card
					});
				}
			}
			if (!count) {
				const empty = document.createElement("p");
				empty.className = "svc-empty";
				empty.textContent = query ? "No matching links." : "No links embedded in this video.";
				body.append(empty);
			}
		} else {
			let count = 0;
			for (const ch of chapters) {
				if (!query && !ch.transcript.length) continue;
				const matchedBlocks = ch.transcript.filter((b) => matchesQuery(`${ch.title} ${b.text}`));
				const matchedSnippets = ch.snippets.filter((s) => matchesQuery(`${ch.title} ${s.label ?? ""} ${s.language ?? ""} ${s.code}`));
				const matchedLinks = ch.links.filter((l) => matchesQuery(`${ch.title} ${l.label} ${l.url}`));
				const titleMatched = matchesQuery(ch.title);
				if (query && !titleMatched && !matchedBlocks.length && !matchedSnippets.length && !matchedLinks.length) continue;
				count++;
				const card = document.createElement("div");
				card.className = "svc-chapter";
				card.append(createChapterHeader(ch));
				const blocksToShow = query && !titleMatched ? matchedBlocks : ch.transcript;
				for (const block of blocksToShow) {
					const p = document.createElement("p");
					p.className = "svc-para";
					p.tabIndex = 0;
					p.setAttribute("role", "button");
					p.setAttribute("aria-label", `Seek to ${formatChapterTime(block.start_ms)}: ${block.text.slice(0, 80)}`);
					p.addEventListener("keydown", (event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							event.stopPropagation();
							options.onSeek(block.start_ms);
						}
					});
					if (block.approximate) {
						const approx = document.createElement("span");
						approx.className = "svc-approx";
						approx.textContent = "Approx";
						p.append(approx);
					}
					if (block.words.length) for (let i = 0; i < block.words.length; i++) {
						const word = block.words[i];
						const span = document.createElement("span");
						span.className = "svc-word svc-word-future";
						span.textContent = word.text;
						span.addEventListener("click", () => options.onSeek(word.start_ms));
						p.append(span);
						if (i < block.words.length - 1) p.append(document.createTextNode(" "));
						wordNodes.push({
							el: span,
							startMs: word.start_ms,
							endMs: word.end_ms
						});
					}
					else {
						const span = document.createElement("span");
						span.className = "svc-word svc-word-future";
						span.textContent = block.text;
						span.addEventListener("click", () => options.onSeek(block.start_ms));
						p.append(span);
						wordNodes.push({
							el: span,
							startMs: block.start_ms,
							endMs: block.end_ms
						});
					}
					card.append(p);
				}
				const snippetsToShow = query ? matchedSnippets : [];
				const linksToShow = query ? matchedLinks : [];
				if (snippetsToShow.length || linksToShow.length) {
					const resList = document.createElement("div");
					resList.className = "svc-res-list";
					for (const snippet of snippetsToShow) resList.append(createSnippetCard(ch, snippet));
					for (const link of linksToShow) {
						const node = createLinkCard(ch, link);
						if (node) resList.append(node);
					}
					if (resList.childElementCount > 0) card.append(resList);
				}
				body.append(card);
				chapterNodes.push({
					chapter: ch,
					card
				});
			}
			if (!count) {
				const empty = document.createElement("p");
				empty.className = "svc-empty";
				empty.textContent = query ? "No matching transcript, commands, or links." : "No narration in this video.";
				body.append(empty);
			}
		}
		syncPlayback(lastElapsedMs, false);
	};
	const syncPlayback = (elapsedMs, playing) => {
		lastElapsedMs = elapsedMs;
		const activeCh = activeChapterAt(chapters, elapsedMs);
		for (const item of chapterNodes) {
			const isActive = activeCh?.id === item.chapter.id;
			item.card.classList.toggle("active", isActive);
			if (item.progFill) {
				const span = Math.max(1, item.chapter.end_ms - item.chapter.start_ms);
				const pct = elapsedMs <= item.chapter.start_ms ? 0 : elapsedMs >= item.chapter.end_ms ? 100 : (elapsedMs - item.chapter.start_ms) / span * 100;
				item.progFill.style.width = `${pct}%`;
			}
		}
		let activeWordEl;
		for (const item of wordNodes) if (elapsedMs >= item.startMs && elapsedMs < item.endMs) {
			if (!item.el.classList.contains("svc-word-active")) item.el.className = "svc-word svc-word-active";
			activeWordEl = item.el;
		} else if (elapsedMs >= item.endMs) {
			if (!item.el.classList.contains("svc-word-past")) item.el.className = "svc-word svc-word-past";
		} else if (!item.el.classList.contains("svc-word-future")) item.el.className = "svc-word svc-word-future";
		if (activeTab === "all" && activeWordEl && followNarrator && (playing || lastScrolledWord === void 0)) {
			if (activeWordEl !== lastScrolledWord) {
				lastScrolledWord = activeWordEl;
				const bodyRect = body.getBoundingClientRect();
				const relTop = activeWordEl.getBoundingClientRect().top - bodyRect.top;
				if (relTop < bodyRect.height * .18 || relTop > bodyRect.height * .68) {
					programmaticScrollUntil = performance.now() + 700;
					const targetTop = body.scrollTop + relTop - bodyRect.height * .32;
					body.scrollTo({
						top: Math.max(0, targetTop),
						behavior: "smooth"
					});
				}
			}
		}
	};
	const onUserScroll = (event) => {
		if (event.type === "scroll" && performance.now() < programmaticScrollUntil) return;
		if (activeTab !== "all" || !wordNodes.length) return;
		if (followNarrator) {
			followNarrator = false;
			followBtn.classList.add("visible");
		}
	};
	const onSearchInput = () => {
		query = searchInput.value.trim().toLowerCase();
		renderContent();
	};
	const setTab = (tab) => {
		if (activeTab === tab) return;
		activeTab = tab;
		if (tab !== "all") followBtn.classList.remove("visible");
		else if (!followNarrator) followBtn.classList.add("visible");
		renderContent();
		options.onTabChange?.(tab);
	};
	body.addEventListener("scroll", onUserScroll, { passive: true });
	body.addEventListener("wheel", onUserScroll, { passive: true });
	body.addEventListener("touchmove", onUserScroll, { passive: true });
	searchInput.addEventListener("input", onSearchInput);
	renderContent();
	return {
		update: syncPlayback,
		setTab,
		getTab: () => activeTab,
		focusSearch() {
			searchInput.focus();
		},
		dispose() {
			clearPreviews();
			body.removeEventListener("scroll", onUserScroll);
			body.removeEventListener("wheel", onUserScroll);
			body.removeEventListener("touchmove", onUserScroll);
			searchInput.removeEventListener("input", onSearchInput);
			root.remove();
		}
	};
}
// entry.js
const params = new URLSearchParams(location.search);
function mountPlayerShell() {
	let root = document.getElementById("webvideo-root");
	if (!root) {
		root = document.createElement("div");
		root.id = "webvideo-root";
		document.body.replaceChildren(root);
	}
	const ratio = params.get("aspect")?.split("/").map(Number);
	if (ratio?.length === 2 && ratio.every((value) => Number.isFinite(value) && value > 0)) root.dataset.aspect = ratio.join(" / ");
	const initialRatio = (root.getAttribute("data-aspect") || "1920 / 1080").trim();
	if (!document.getElementById("sv-player-styles")) {
		const style = document.createElement("style");
		style.id = "sv-player-styles";
		style.textContent = `:root { color-scheme: dark; font: 14px/1.4 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #f8fafc; background: #0b0f19; --svc-accent: #60a5fa; --sv-stage-ratio: ${initialRatio}; }
* { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #0b0f19; }
#webvideo-root { width: 100%; height: 100%; display: grid; grid-template-rows: minmax(0, 1fr) auto; }
#workspace { display: grid; grid-template-columns: minmax(0, 1fr); min-height: 0; min-width: 0; overflow: hidden; }
#stage-wrap { position: relative; display: grid; place-items: center; min-height: 0; min-width: 0; background: #0b0f19; overflow: hidden; container-type: size; }
#stage { position: relative; width: min(100cqi, calc(100cqb * (var(--sv-stage-ratio)))); max-height: 100cqb; aspect-ratio: var(--sv-stage-ratio); overflow: hidden; background: #0b0f19; }
#stage[data-loading="true"]::after { content: ""; position: absolute; inset: 0; background: radial-gradient(circle at 50% 45%, #16212c 0%, #090b0d 72%); z-index: 20; pointer-events: none; }
#stage:fullscreen, #stage:-webkit-full-screen { width: min(100vw, calc(100vh * (var(--sv-stage-ratio)))); height: min(100vh, calc(100vw / (var(--sv-stage-ratio)))); max-height: 100vh; margin: auto; }
#stage-content { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; }
#zoom-layer { position: relative; width: 100%; height: 100%; transform-origin: 0 0; }
#frame-img { display: block; width: 100%; height: 100%; object-fit: contain; user-select: none; }
#media-video { display: none; position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
#deck-frame { visibility: hidden; position: absolute; inset: 0; width: 100%; height: 100%; border: 0; pointer-events: none; background: #000; }
#card-canvas { display: none; position: absolute; inset: 0; width: 100%; height: 100%; }
#hero-play { position: absolute; inset: 0; z-index: 10; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 14px; border: 0; background: radial-gradient(circle at center, rgba(15, 23, 42, 0.62) 0%, rgba(15, 23, 42, 0.28) 70%); color: #f8fafc; cursor: pointer; padding: 24px; transition: background 0.16s ease; }
#hero-play:hover { background: radial-gradient(circle at center, rgba(15, 23, 42, 0.72) 0%, rgba(15, 23, 42, 0.35) 70%); }
#hero-play .hero-circle { width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; background: var(--svc-accent); color: var(--accent-ink); font-size: 28px; padding-left: 4px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45); transition: transform 0.14s ease; }
#hero-play:hover .hero-circle { transform: scale(1.06); }
#hero-play .hero-meta { display: flex; flex-direction: column; align-items: center; gap: 4px; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.65); }
#hero-title { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
#hero-dur { text-align: center; max-width: 90%; font-size: 12px; font-weight: 600; color: #cbd5e1; background: rgba(15, 23, 42, 0.78); padding: 2px 10px; border-radius: 999px; border: 1px solid rgba(148, 163, 184, 0.25); }
#diagram-container { display: none; position: absolute; inset: 0; box-sizing: border-box; align-items: center; justify-content: center; }
#diagram-container svg, #diagram-container img { object-fit: contain; width: 100%; height: 100%; display: block; }
#overlay-spotlight-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
#overlay-blend-layers { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
#overlay-blend-layers canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
#overlay-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
#cursor-wrap { position: absolute; pointer-events: none; z-index: 3; display: none; }
#cursor-ripple { position: absolute; left: 0; top: 0; width: 32px; height: 32px; border-radius: 999px; border: 3px solid #785cbe; pointer-events: none; display: none; }
#cursor-svg { display: block; transform: translate(-3px, -2px); filter: drop-shadow(0 2px 4px rgba(0,0,0,0.35)); }
#branding-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4; }
#overlays-layer { position: absolute; inset: 0; pointer-events: none; z-index: 5; }
.sv-overlay-item { position: absolute; object-fit: contain; pointer-events: none; }
#footer #music-btn { font-size:18px; line-height:1 }
#music-panel { inset:auto 12px 72px auto; margin:0; color:var(--ink,#f8fafc); background:var(--surface,#151d28); border:1px solid #8996aa42; border-radius:12px; box-shadow:0 10px 40px #0005; padding:14px; font-size:14px }
#music-panel label { display:flex; align-items:center; gap:10px; cursor:pointer }
#music-panel label + label { margin-top:12px }
#music-panel input { accent-color:var(--svc-accent,#adedd6) }
#banner { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); max-width: min(720px, calc(100% - 32px)); padding: 8px 14px; border-radius: 8px; background: rgba(127, 29, 29, 0.94); border: 1px solid rgba(252, 165, 165, 0.45); color: #fef2f2; font-size: 13px; display: none; z-index: 12; }
#banner { width: max-content; overflow-wrap: anywhere; max-height: calc(100% - 28px); overflow: auto; }
#banner a { color: inherit; }
#banner input { width: 100%; margin-top: 8px; padding: 6px; font: 12px monospace; }
#captions { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); max-width: min(820px, calc(100% - 32px)); padding: 6px 14px; border-radius: 8px; background: rgba(15, 23, 42, 0.88); color: #f8fafc; font-size: 15px; line-height: 1.4; text-align: center; pointer-events: none; display: none; z-index: 11; }
#companion-host { display: none; min-height: 0; min-width: 0; border-left: 1px solid rgba(148, 163, 184, 0.22); overflow: hidden; }
#workspace.panel-open #companion-host { display: block; }

:root { --surface:#151d28; --ink:#f1f5f9; --canvas:#0b1018; --line:#8996aa42; --svc-accent:#adedd6; --accent-ink:#111827 }
:root[data-theme=light] { color-scheme:light; --surface:#fff; --ink:#152234; --canvas:#e6ecf2 }
html body, #workspace, #workspace #stage-wrap { background:var(--canvas); color:var(--ink) }
#footer, body header, .viewer-menu, #guide, #recorder { background:var(--surface); color:var(--ink); border-color:var(--line) }
#hero-play svg { width:32px; height:32px }
#footer { position:relative; padding:0 14px 8px; z-index:30; border-top:1px solid var(--line); font:14px/1.4 system-ui,sans-serif }
#bar { display:flex; align-items:center; gap:4px }
#bar .spacer { flex:1 }
#bar #tr-btn[data-resources] { display:flex; align-items:center; gap:5px }
#tr-btn[data-resources]::after { content:''; width:6px; height:6px; border-radius:50%; background:currentColor }
@media (min-width:1200px) {
  #tr-btn[data-resources]::after { content:attr(data-resources); width:auto; height:auto; background:none; font-size:12px; white-space:nowrap }
}
#footer :is(button,select), header button, #guide button { cursor:pointer; font:inherit; border:0; color:inherit; background:transparent; border-radius:9px; padding:0 8px; min-height:38px }
#footer option { color:CanvasText; background:Canvas }
#footer button:disabled { opacity:.4; cursor:default }
#footer button svg { display:block; width:21px; height:21px; margin:auto }
#footer button:not(.alternate) svg+svg, #footer button.alternate svg:first-child { display:none }
#footer button:enabled:hover, #footer select:hover, header button:enabled:hover { background:#8596ad30 }
#footer #play-btn, #footer button[aria-pressed=true], #companion-host .svc-word-active, #companion-host .svc-tab.active, header button[aria-pressed=true] { background:var(--svc-accent); color:var(--accent-ink) }
#footer #play-btn { border-radius:50%; width:38px; flex:none }
#bar #chapter-pill, #time-label, #source-pill { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:20vw }
#time-label { font-size:12px; font-variant-numeric:tabular-nums }
#viewer-logo { max-width:8vw; max-height:30px; object-fit:contain; margin-right:6px }
#volume { width:80px; accent-color:var(--svc-accent); vertical-align:middle }
.viewer-menu, #guide { border:1px solid var(--line); border-radius:14px; padding:10px; box-shadow:0 10px 40px #0005; max-height:85dvh; overflow:auto }
.viewer-menu { position:absolute; right:10px; bottom:54px; width:min(268px,calc(100vw - 20px)); max-height:calc(100dvh - 66px); z-index:40 }
.viewer-menu.share-menu { width:min(316px,calc(100vw - 20px)); padding:12px }
#footer .viewer-menu :is(button,label,a):not([hidden]), #compact-tools span { display:flex; width:100%; align-items:center; justify-content:space-between; padding:0 12px; min-height:40px; color:inherit }
#footer .share-menu .share-title { font-weight:700; font-size:13px; padding:2px 6px 8px; opacity:.9 }
#footer .share-menu label.share-opt:not([hidden]) { justify-content:flex-start; gap:10px; padding:0 8px; min-height:36px; border-radius:8px; cursor:pointer; font-size:13px }
#footer .share-menu label.share-opt:hover { background:#8596ad22 }
#footer .share-menu .share-opt input { accent-color:var(--svc-accent); width:15px; height:15px; margin:0; flex:none }
#footer .share-menu .share-opt span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
#share-url { display:block; width:100%; margin:8px 0 10px; padding:7px 10px; border-radius:8px; border:1px solid var(--line); background:var(--canvas); color:var(--ink); font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace }
#footer #share-copy-btn { justify-content:center; font-weight:700; background:var(--svc-accent); color:var(--accent-ink); border-radius:9px; min-height:38px }
#footer #share-copy-btn:hover { filter:brightness(1.06) }
#guide { padding:24px; line-height:1.9 }
#guide::backdrop { background:#0009 }
body :focus-visible { outline:3px solid currentColor; outline-offset:-3px }
#workspace { position:relative }
#workspace.panel-open { grid-template-columns:minmax(0,1fr) clamp(300px,var(--panel-width,370px),55vw); grid-template-rows:minmax(0,1fr) }
#divider { position:absolute; right:clamp(300px,var(--panel-width,370px),55vw); top:0; bottom:0; width:10px; transform:translateX(50%); -webkit-user-select:none; user-select:none; touch-action:none; cursor:col-resize; z-index:12 }
#workspace:has(#divider:active) { -webkit-user-select:none; user-select:none }
#divider:hover, #divider:focus-visible { background:var(--svc-accent) }
#workspace:not(.panel-open) #divider { display:none }
#companion-host .svc-para { font-size:15px; line-height:1.75 }
#companion-host .svc-word-active { border-radius:4px; font-weight:inherit }
[data-theme=light] #companion-host :is(.svc-panel,.svc-head,.svc-body,.svc-chapter,.svc-search,button) { background:var(--surface); color:var(--ink) }
[data-theme=light] #companion-host :is(.svc-panel,.svc-body) :is(span,p,a,div):not(.svc-word-active) { color:var(--ink) }
[data-theme=light] #companion-host :is(.svc-link,.svc-snippet-head,.svc-snippet) { background:#e2e8f0; color:var(--ink) }
[data-theme=light] #companion-host .svc-snippet-code { color:var(--ink) }
[data-theme=light] #companion-host .svc-tab.active { background:var(--svc-accent); color:var(--accent-ink) }
[data-theme=light] #companion-host .svc-word-future { opacity:.72 }
[data-theme=light] header :is(#deck,#status,#pacing) { color:var(--ink) }
.cinema header { display:none }
.cinema body:has(header) { grid-template-rows:minmax(0,1fr) auto }
.cinema #stage-wrap, .cinema main { padding:0 }
.cinema.idle #footer { position:absolute; bottom:0; width:100% }
#companion-host .svc-chapter.active { border-color:var(--svc-accent) }
#companion-host .svc-chapter-num { color:var(--accent-ink); background:var(--svc-accent) }
[data-theme=light] #companion-host .svc-panel span.svc-chapter-num { color:var(--accent-ink) }
#footer .viewer-menu button[aria-pressed=true] { color:var(--accent-ink) }
.idle #footer:not(:has(:focus-visible)) { opacity:0; pointer-events:none }
@media (max-width:960px) {
  #divider { display:none }
  #workspace.panel-open { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,1fr) }
  #footer { padding:0 5px 5px }
  #bar { gap:0 }
  #companion-host :is(.svc-close,.svc-tab) { min-height:36px }
  #companion-host .svc-close { min-width:36px }
  #companion-host .svc-search { font-size:16px }
  #footer .svc-scrub { height:36px }
  #footer #bar button, #footer select { min-width:44px; min-height:44px }
  #volume-slot:empty, #speed-slot:empty, #bar #viewer-logo { display:none }
  #bar #chapter-pill { max-width:12vw }
  #companion-host .svc-head { gap:4px; padding:5px }
  body header { padding:4px; gap:4px }
  header .brand, header #deck, header #pacing { display:none }
  #stage #preview-captions, #stage-wrap #captions { font-size:clamp(11px,3vw,15px); bottom:4px; width:max-content; max-width:95%; padding:2px 6px }
}
@media (max-width:960px) and (orientation:landscape) {
  #workspace.panel-open { grid-template-columns:minmax(0,1fr) clamp(min(265px,55vw),42vw,340px); grid-template-rows:minmax(0,1fr) }
}
@media (max-width:720px) {
  #bar :is(#prev-ch-btn,#next-ch-btn,#chapter-pill) { display:none }
  #time-label { max-width:calc(100vw - 368px); margin-left:6px }
  #footer #bar #play-btn { width:44px }
}
@media (max-width:560px) {
  #bar #fs-stage-btn { display:none }
  #footer #bar button { min-width:36px; padding:0 5px }
  #footer #bar #play-btn { width:38px }
  #time-label { max-width:none; margin-left:4px; font-size:11px }
}

html.sv-transparent, .sv-transparent body, .sv-transparent #workspace, .sv-transparent #workspace #stage-wrap,
.sv-transparent #stage, .sv-transparent #media-video, .sv-transparent #deck-frame { background: transparent; }
html.sv-transparent { color-scheme: normal; }
.sv-transparent #stage[data-loading="true"]::after { background: none; }`;
		document.head.appendChild(style);
	}
	if (!document.getElementById("stage")) root.innerHTML = `<div id="workspace">
  <div id="stage-wrap">
    <div id="stage" data-loading="true">
      <div id="stage-content">
        <div id="zoom-layer">
          <img id="frame-img" alt="">
          <video id="media-video" playsinline preload="metadata"></video>
          <iframe id="deck-frame" tabindex="-1" title="Presentation slides" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe>
          <canvas id="card-canvas"></canvas>
          <div id="diagram-container"></div>
          <canvas id="overlay-spotlight-canvas"></canvas>
          <div id="overlay-blend-layers"></div>
          <canvas id="overlay-canvas"></canvas>
          <div id="cursor-wrap" aria-hidden="true">
            <span id="cursor-ripple"></span>
            <svg id="cursor-svg" width="24" height="24" viewBox="0 0 24 24">
              <path id="cursor-path" d="M4 2 L4 19 L9.2 14.4 L12.8 21 L15.4 19.6 L11.8 13 L18.5 13 Z" fill="#785cbe" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
      </div>
      <canvas id="branding-canvas" aria-hidden="true"></canvas>
      <div id="overlays-layer" aria-hidden="true"></div>
      <button id="hero-play" type="button" aria-label="Play video"><span class="hero-circle" aria-hidden="true"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M6 4l13 8-13 8z"/></svg></span><span class="hero-meta"><strong id="hero-title"></strong><span id="hero-dur"></span></span></button>
    </div>
    <div id="banner" role="status"></div>
    <div id="captions" role="region" aria-live="polite" aria-label="Captions"></div>
  </div>
  <div id="companion-host"></div>
</div>
<footer id="footer">
  <div id="timeline-host"></div>
  <div id="bar" role="region" aria-label="Playback controls">
    <img id="viewer-logo" alt="" hidden>
    <button id="play-btn" title="Play" aria-label="Play"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M6 4l13 8-13 8z"/></svg><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M8 5v14M16 5v14"/></svg></button>
    <button id="prev-ch-btn" title="Previous chapter ([)" aria-label="Previous chapter ([)"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M5 5v14M19 5L8 12l11 7z"/></svg></button>
    <button id="chapter-pill" title="Open chapters">Chapters</button>
    <button id="next-ch-btn" title="Next chapter (])" aria-label="Next chapter (])"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M19 5v14M5 5l11 7-11 7z"/></svg></button>
    <span id="time-label"></span>
    <span class="spacer"></span>
    <button id="mute-btn" title="Mute" aria-label="Mute"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/></svg><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/></svg></button>
    <span id="volume-slot"><input id="volume" type="range" min="0" max="1" step=".01" value="1" aria-label="Volume"></span>
    <span id="speed-slot"><select id="rate-select" aria-label="Playback speed">
      <option value="0.5" >0.5×</option><option value="0.75" >0.75×</option><option value="1" selected>1×</option><option value="1.25" >1.25×</option><option value="1.5" >1.5×</option><option value="2" >2×</option>
    </select></span>
    <button id="cc-btn" title="Captions" aria-label="Captions"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M2 5h20v14H2zM10 10H7v4h3m7-4h-3v4h3"/></svg></button>
    <button id="tr-btn" title="Companion" aria-label="Companion"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 4h18v16H3zM14 4v16M17 8h1m-1 4h1"/></svg></button>
    <button id="share-btn" title="Share" aria-label="Share"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M16 6l-4-4-4 4M12 2v13"/></svg></button>
    <button id="settings" title="Settings" aria-label="Settings"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 7h6m4 0h6M4 17h10m4 0h2M10 5h4v4h-4zM14 15h4v4h-4z"/></svg></button>
    <button id="fs-btn" title="Fullscreen with companion (F)" aria-label="Fullscreen with companion (F)"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M14 4v16M17.5 9v6"/></svg><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/></svg></button>
    <button id="fs-stage-btn" title="Stage-only fullscreen (S)" aria-label="Stage-only fullscreen (S)"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/></svg></button>
  </div>
  <div id="share-menu" class="viewer-menu share-menu" role="dialog" aria-label="Share video" hidden>
    <div class="share-title">Share video</div>
    <label class="share-opt"><input id="share-opt-time" type="checkbox"><span id="share-time-text">Start at 0:00</span></label>
    <label class="share-opt"><input id="share-opt-companion" type="checkbox" checked><span id="share-companion-text">Companion</span></label>
    <label class="share-opt" id="share-opt-captions-row"><input id="share-opt-captions" type="checkbox"><span id="share-captions-text">Captions</span></label>
    <input id="share-url" type="text" readonly aria-label="Shareable link">
    <button id="share-copy-btn" type="button">Copy link</button>
  </div>
  <div id="settings-menu" class="viewer-menu" hidden>
    <div id="compact-tools" hidden><label id="volume-small">Volume</label><label id="speed-small">Speed</label></div>
    <button id="restart-btn">Restart</button>
    <button id="cinema" aria-pressed="false">Cinema mode</button>
    <button id="shortcuts">Keyboard shortcuts (?)</button>
    <label>Theme <select id="theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>
    <label>Accent <input type="color" id="accent" value="#adedd6"></label>
    <a id="source-pill" target="_blank" rel="noopener noreferrer" hidden></a>
  </div>
  <dialog id="guide" aria-labelledby="guide-title"><strong id="guide-title">Keyboard shortcuts</strong>
    <p>Space · Play or pause<br>← / → · Skip 5 seconds<br>[ / ] · Previous or next chapter<br>M · Mute<br>C · Captions<br>T · Companion<br>/ · Search<br>F · Fullscreen with companion<br>S · Stage only<br>? · Shortcuts<br>Esc · Close</p>
    <form method="dialog"><button>Close</button></form>
  </dialog>
</footer>`;
}
mountPlayerShell();
const controlsHidden = params.get("controls") === "hidden";
const loop = params.get("loop") === "1" || params.get("loop") === "true";
document.documentElement.classList.toggle("sv-transparent", params.get("background") === "transparent");
if (controlsHidden) {
	document.getElementById("footer").hidden = true;
	document.getElementById("shortcuts").disabled = true;
	if (!params.has("panel") && !params.has("transcript")) params.set("panel", "0");
}
function webVideoUrls(target) {
	if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) throw new Error("Expected an HTTP or HTTPS video URL without credentials");
	const page = new URL(target.href);
	const isManifest = page.pathname.endsWith("/webvideo.json");
	if (page.pathname.endsWith(".json") && !isManifest) throw new Error("Expected webvideo.json");
	if (isManifest) page.pathname = page.pathname.slice(0, -13) + "index.html";
	else if (!/\/index\.html?$/i.test(page.pathname)) {
		if (!page.pathname.endsWith("/")) page.pathname += "/";
		page.pathname += "index.html";
	}
	const manifest = isManifest ? new URL(target.href) : new URL("webvideo.json", page);
	manifest.hash = "";
	return {
		page,
		manifest
	};
}
function resolveBundleEndpoints(rawTargetUrl) {
	let bundleUrl;
	if (rawTargetUrl?.trim()) {
		bundleUrl = webVideoUrls(new URL(rawTargetUrl.trim())).manifest;
		const loopback = [
			"127.0.0.1",
			"localhost",
			"[::1]"
		].includes(bundleUrl.hostname);
		if (bundleUrl.protocol === "http:" && bundleUrl.origin !== window.origin && !loopback) throw new Error("External video URLs must use https:// (or http://localhost for local development).");
	} else {
		const configured = document.getElementById("webvideo-root")?.dataset?.bundle?.trim() || "./webvideo.json";
		bundleUrl = new URL(configured, location.href);
	}
	return {
		rootBase: new URL("./", bundleUrl).href,
		bundleUrl,
		externalHost: bundleUrl.origin !== window.origin ? bundleUrl.host : ""
	};
}
let endpointError = "";
let rootBase = "";
let bundleUrl;
let externalHost = "";
try {
	const resolved = resolveBundleEndpoints(params.get("url"));
	rootBase = resolved.rootBase;
	bundleUrl = resolved.bundleUrl;
	externalHost = resolved.externalHost;
} catch (err) {
	endpointError = err instanceof Error ? err.message : String(err);
}
const stageEl = document.getElementById("stage");
const stageContent = document.getElementById("stage-content");
const frameImg = document.getElementById("frame-img");
const mediaVideo = document.getElementById("media-video");
const deckFrame = document.getElementById("deck-frame");
const heroPlayBtn = document.getElementById("hero-play");
const heroTitleEl = document.getElementById("hero-title");
const heroDurEl = document.getElementById("hero-dur");
const shareMenu = document.getElementById("share-menu");
const shareOptTime = document.getElementById("share-opt-time");
const shareTimeText = document.getElementById("share-time-text");
const shareOptCompanion = document.getElementById("share-opt-companion");
const shareCompanionText = document.getElementById("share-companion-text");
const shareOptCaptionsRow = document.getElementById("share-opt-captions-row");
const shareOptCaptions = document.getElementById("share-opt-captions");
const shareCaptionsText = document.getElementById("share-captions-text");
const shareUrlInput = document.getElementById("share-url");
const shareCopyBtn = document.getElementById("share-copy-btn");
const sourcePill = document.getElementById("source-pill");
const cardCanvas = document.getElementById("card-canvas");
if (externalHost && sourcePill) {
	sourcePill.textContent = `Source: ${externalHost}`;
	sourcePill.href = rootBase;
	sourcePill.title = `External bundle loaded from ${rootBase}`;
	sourcePill.hidden = false;
}
let activeMediaSrc = "";
let pendingMediaSeekSec = null;
let mediaLoadFailed = false;
let mediaAudioCtx = null;
let mediaGainNode = null;
let activeMediaAction = "";
let activeDeckSrc = "";
let lastDeckStepKey = "";
let appliedDeckStepKey = "";
let initialDeckSynced = false;
let initialDeckRevealTimer = 0;
let pendingDeckSeek = false;
let deckFrameLoaded = false;
let hasInteracted = false;
const audioPromises = /* @__PURE__ */ new Map();
const prefetchedFrames = /* @__PURE__ */ new Set();
let lastPrefetchSceneId = "";
function resumeFromMediaBuffer() {
	if (bundle) render();
}
mediaVideo.addEventListener("loadedmetadata", () => {
	if (pendingMediaSeekSec !== null && mediaVideo.readyState >= 1) {
		mediaVideo.currentTime = pendingMediaSeekSec;
		pendingMediaSeekSec = null;
	}
	resumeFromMediaBuffer();
});
mediaVideo.addEventListener("loadeddata", resumeFromMediaBuffer);
mediaVideo.addEventListener("canplay", resumeFromMediaBuffer);
mediaVideo.addEventListener("playing", resumeFromMediaBuffer);
mediaVideo.addEventListener("seeked", resumeFromMediaBuffer);
mediaVideo.addEventListener("waiting", () => {
	if (engine.status !== "playing" || mediaLoadFailed || !bundle) return;
	const sc = activeSceneAt(engine.elapsedMs);
	if (sc?.kind !== "media") return;
	const ps = mediaPlayAt(sc.id, engine.elapsedMs);
	if (ps && !ps.frozen) engine.hold(true);
});
mediaVideo.addEventListener("error", () => {
	mediaLoadFailed = true;
	resumeFromMediaBuffer();
});
function setMediaAudioGain(shouldMute, vol) {
	const targetGain = shouldMute ? 0 : Math.max(0, vol);
	if (targetGain > 1 && !mediaGainNode) {
		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		if (AudioCtx) try {
			mediaAudioCtx = new AudioCtx();
			const source = mediaAudioCtx.createMediaElementSource(mediaVideo);
			mediaGainNode = mediaAudioCtx.createGain();
			source.connect(mediaGainNode);
			mediaGainNode.connect(mediaAudioCtx.destination);
		} catch {
			mediaAudioCtx = null;
			mediaGainNode = null;
		}
	}
	if (mediaGainNode) {
		if (mediaAudioCtx?.state === "suspended" && !shouldMute) mediaAudioCtx.resume().catch(() => {});
		mediaVideo.muted = shouldMute;
		mediaVideo.volume = 1;
		mediaGainNode.gain.value = targetGain;
	} else {
		mediaVideo.muted = shouldMute;
		mediaVideo.volume = Math.max(0, Math.min(1, targetGain));
	}
}
const remoteDeckGeometryCache = /* @__PURE__ */ new Map();
const pendingRemoteDeckGeometry = /* @__PURE__ */ new Set();
let remoteDeckGeometryGeneration = 0;
function invalidateRemoteDeckGeometry() {
	remoteDeckGeometryGeneration += 1;
	remoteDeckGeometryCache.clear();
	pendingRemoteDeckGeometry.clear();
}
function sanitizeSvgElement(svg) {
	for (const forbidden of Array.from(svg.querySelectorAll("script, iframe, frame, frameset, object, embed, applet, base, meta, link, form, input, button, select, textarea, audio, video, portal"))) forbidden.remove();
	if (externalHost) {
		for (const node of svg.querySelectorAll("*")) if (node.localName.toLowerCase() === "foreignobject") node.remove();
	}
	const nodes = [svg, ...Array.from(svg.querySelectorAll("*"))];
	for (const el of nodes) {
		for (const attr of Array.from(el.attributes)) {
			const name = attr.name.toLowerCase();
			if (name.startsWith("on") || name === "srcdoc") {
				el.removeAttribute(attr.name);
				continue;
			}
			if (name === "href" || name === "xlink:href" || name === "src" || name === "action" || name === "formaction" || name === "data" || name === "poster") {
				const val = attr.value.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
				if (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:text/html")) el.removeAttribute(attr.name);
			} else if (name === "style") {
				if (/expression\s*\(|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|@import/i.test(attr.value)) el.removeAttribute(attr.name);
			}
		}
		if (el.tagName.toLowerCase() === "style" && el.textContent) {
			if (/expression\s*\(|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|@import/i.test(el.textContent)) el.textContent = "";
		}
	}
	return svg;
}
function baseDeckSceneId(sceneId) {
	return typeof sceneId === "string" && sceneId.includes(" · ") ? sceneId.split(" · ")[0] : sceneId;
}
function measureHtmlDeckGeometry(scene, ms) {
	if (!bundle) return [];
	const win = deckFrame.contentWindow;
	if (!win) return [];
	const st = deckStateAt(ms);
	const rawSceneId = baseDeckSceneId(scene.id);
	const requests = geometryRequests({
		annotations: (bundle.schedule?.annotations ?? []).filter((a) => a.scene === rawSceneId),
		camera: (bundle.schedule?.camera ?? []).filter((c) => c.scene === rawSceneId)
	});
	if (!requests.length) return [];
	let doc = null;
	try {
		doc = deckFrame.contentDocument;
	} catch {
		doc = null;
	}
	if (!doc) {
		const geomKey = `${rawSceneId}:${st.index}:${st.click}`;
		if (!remoteDeckGeometryCache.has(geomKey) && !pendingRemoteDeckGeometry.has(geomKey)) {
			pendingRemoteDeckGeometry.add(geomKey);
			win.postMessage({
				type: "slidevideo-html-deck-measure",
				requestKey: geomKey,
				generation: remoteDeckGeometryGeneration,
				index: st.index,
				click: st.click,
				viewport: bundle.viewport,
				requests
			}, new URL(rootBase).origin);
		}
		return remoteDeckGeometryCache.get(geomKey) || [];
	}
	return measureHtmlDeckRequests(doc, scene.adapter, st.index, bundle.viewport, requests);
}
let lastDeckMediaSignature = "";
let lastDeckMediaPostAt = 0;
function deckMediaStatesAt(ms) {
	if (!bundle?.schedule?.actions) return [];
	const standaloneMediaSceneIds = new Set((bundle.scenes ?? []).filter((s) => s.kind === "media").map((s) => s.id));
	const byMediaId = /* @__PURE__ */ new Map();
	for (const item of bundle.schedule.actions) {
		if (item.action.type !== "play" || standaloneMediaSceneIds.has(item.scene)) continue;
		const mediaId = item.action.media;
		const rate = item.action.rate ?? 1;
		const trimStartMs = item.action.trim_start_ms ?? 0;
		const trimEndMs = item.action.trim_end_ms ?? trimStartMs + (item.end_ms - item.start_ms) * rate;
		if (ms >= item.start_ms && ms < item.end_ms) {
			const sourceSec = (trimStartMs + (ms - item.start_ms) * rate) / 1e3;
			byMediaId.set(mediaId, {
				id: mediaId,
				active: true,
				sourceSec,
				rate: Math.max(.25, Math.min(4, rate * engine.rate)),
				muted: Boolean(engine.muted || item.action.audio === "muted"),
				volume: engine.volume * Math.max(0, item.action.volume ?? 1)
			});
		} else if (!byMediaId.has(mediaId) || !byMediaId.get(mediaId).active) {
			if (ms >= item.end_ms) byMediaId.set(mediaId, {
				id: mediaId,
				active: false,
				sourceSec: trimEndMs / 1e3,
				rate: 1,
				muted: true,
				volume: 0
			});
			else if (!byMediaId.has(mediaId)) byMediaId.set(mediaId, {
				id: mediaId,
				active: false,
				sourceSec: trimStartMs / 1e3,
				rate: 1,
				muted: true,
				volume: 0
			});
		}
	}
	return Array.from(byMediaId.values());
}
function syncHtmlDeckMedia(deckVisible, force = false) {
	if (!deckFrameLoaded || !deckFrame.contentWindow) return;
	const media = deckMediaStatesAt(engine.elapsedMs);
	const playing = Boolean(deckVisible && engine.status === "playing" && !engine.bufferingAudio && !engine.held);
	const anyActive = media.some((m) => m.active);
	const sig = JSON.stringify({
		playing,
		items: media.map((m) => ({
			id: m.id,
			active: m.active,
			rate: m.rate,
			muted: m.muted,
			volume: m.volume,
			secBucket: playing && m.active ? 0 : Math.round(m.sourceSec * 20)
		}))
	});
	const now = performance.now();
	if (!force && sig === lastDeckMediaSignature && !(playing && anyActive && now - lastDeckMediaPostAt >= 250)) return;
	lastDeckMediaSignature = sig;
	lastDeckMediaPostAt = now;
	deckFrame.contentWindow.postMessage({
		type: "slidevideo-html-deck-media",
		playing,
		media
	}, new URL(rootBase).origin);
}
const cardCtx = cardCanvas.getContext("2d");
const diagramContainer = document.getElementById("diagram-container");
const diagramSvgCache = /* @__PURE__ */ new Map();
const diagramSvgPromises = /* @__PURE__ */ new Map();
const diagramImageCache = /* @__PURE__ */ new Map();
let activeDiagramSvg = "";
let cardMaskCanvas = null;
let cardMaskCtx = null;
function ensureCardSpotlightScratch(w, h) {
	if (!cardMaskCanvas) cardMaskCanvas = document.createElement("canvas");
	if (cardMaskCanvas.width !== w) cardMaskCanvas.width = w;
	if (cardMaskCanvas.height !== h) cardMaskCanvas.height = h;
	if (!cardMaskCtx) cardMaskCtx = cardMaskCanvas.getContext("2d");
	return {
		context: cardMaskCtx,
		drawTo(target, rect) {
			target.drawImage(cardMaskCanvas, rect.x, rect.y, rect.width, rect.height, rect.x, rect.y, rect.width, rect.height);
		}
	};
}
const brandingCanvas = document.getElementById("branding-canvas");
const brandingCtx = brandingCanvas.getContext("2d");
const zoomLayer = document.getElementById("zoom-layer");
const spotlightCanvas = document.getElementById("overlay-spotlight-canvas");
const spotlightCtx = spotlightCanvas.getContext("2d");
const blendLayersHost = document.getElementById("overlay-blend-layers");
const blendLayerPool = [];
const canvas = document.getElementById("overlay-canvas");
const ctx = canvas.getContext("2d");
function resetOverlayCanvases(w, h) {
	if (canvas.width !== w) canvas.width = w;
	if (canvas.height !== h) canvas.height = h;
	ctx.clearRect(0, 0, w, h);
	if (spotlightCanvas.width !== w) spotlightCanvas.width = w;
	if (spotlightCanvas.height !== h) spotlightCanvas.height = h;
	spotlightCtx.clearRect(0, 0, w, h);
	for (const layer of blendLayerPool) layer.canvas.style.display = "none";
}
function paintOverlayEffects(effects, ms) {
	const w = canvas.width;
	const h = canvas.height;
	if (hasActiveSpotlight(effects, ms)) paintSpotlightMask(spotlightCtx, effects, ms);
	const groups = groupEffectsByBlend(effects, ms);
	for (let i = 0; i < groups.length; i++) {
		const group = groups[i];
		let layer = blendLayerPool[i];
		if (!layer) {
			const layerCanvas = document.createElement("canvas");
			blendLayersHost.appendChild(layerCanvas);
			layer = {
				canvas: layerCanvas,
				ctx: layerCanvas.getContext("2d")
			};
			blendLayerPool.push(layer);
		}
		if (layer.canvas.width !== w) layer.canvas.width = w;
		if (layer.canvas.height !== h) layer.canvas.height = h;
		layer.ctx.clearRect(0, 0, w, h);
		layer.canvas.style.mixBlendMode = group.blend === "darken" ? "darken" : "normal";
		layer.canvas.style.display = "block";
		layer.ctx.save();
		paintPrimitives(layer.ctx, group.primitives, { backdrop: false });
		layer.ctx.restore();
	}
	if (hasActiveArrow(effects, ms)) paintArrows(ctx, effects, ms);
	if (hasActiveStamp(effects, ms)) paintStamps(ctx, effects, ms);
	if (hasActiveLaser(effects, ms)) paintLasers(ctx, effects, ms);
}
const cursorWrap = document.getElementById("cursor-wrap");
const cursorRipple = document.getElementById("cursor-ripple");
const cursorPath = document.getElementById("cursor-path");
const overlaysLayer = document.getElementById("overlays-layer");
const workspaceEl = document.getElementById("workspace");
const companionHost = document.getElementById("companion-host");
const timelineHost = document.getElementById("timeline-host");
const banner = document.getElementById("banner");
const captionsEl = document.getElementById("captions");
const playBtn = document.getElementById("play-btn");
const restartBtn = document.getElementById("restart-btn");
const prevChBtn = document.getElementById("prev-ch-btn");
const chapterPill = document.getElementById("chapter-pill");
const nextChBtn = document.getElementById("next-ch-btn");
const timeLabel = document.getElementById("time-label");
const ccBtn = document.getElementById("cc-btn");
const trBtn = document.getElementById("tr-btn");
const muteBtn = document.getElementById("mute-btn");
const fsStageBtn = document.getElementById("fs-stage-btn");
const fsBtn = document.getElementById("fs-btn");
let bundle = null;
let chapters = [];
let scrubberUi = null;
let companionUi = null;
let lastChapterId = "";
let brandingLogo = void 0;
let lastBrandingScene = void 0;
const flowManifests = /* @__PURE__ */ new Map();
const audioUrls = /* @__PURE__ */ new Map();
const overlayNodes = /* @__PURE__ */ new Map();
const engine = createPlayback({
	get duration() {
		return bundle?.duration_ms ?? 0;
	},
	get cues() {
		return bundle?.audio ?? [];
	},
	source: (src) => audioUrls.get(src) ?? ensureAudioCue(src),
	mediaAt: (ms) => activeSceneAt(ms)?.kind === "media",
	mediaTime(ms) {
		const scene = activeSceneAt(ms);
		if (scene?.kind !== "media" || mediaLoadFailed || mediaVideo.seeking) return;
		const state = mediaPlayAt(scene.id, ms);
		if (!state || state.frozen || state.audio !== "source") return;
		if (mediaVideo.ended) return state.endMs;
		if (mediaVideo.paused) return;
		return Math.min(state.endMs, ms + (mediaVideo.currentTime - state.sourceSec) * 1e3 / state.rate);
	},
	onPlaybackBlocked() {
		pendingDeckSeek = true;
		activeMediaAction = "";
		render();
		postState(true);
	},
	frame() {
		if (loop && engine.status === "ended" && bundle.duration_ms > 0) return play();
		render();
		if (engine.status === "ended") postState(true);
	}
});
const viewer = viewerState(engine, params, () => {
	const sc = activeSceneAt(engine.elapsedMs);
	syncHtmlDeckMedia(Boolean(sc && sc.kind === "html-deck"), true);
	render();
	postState(true);
});
engine.setMuted(params.get("muted") === "1" || params.get("muted") === "true");
let captionsOn = viewer.captions;
let panelOpen = viewer.panel;
const rawTab = (params.get("tab") || "").trim().toLowerCase();
const initialTab = rawTab === "chapters" || rawTab === "code" || rawTab === "links" ? rawTab : "all";
let lastPostedMs = -1;
let lastPostedStatus = "";
function resolveScopedBundleUrl(rel, base) {
	if (typeof rel !== "string") throw new Error("Invalid bundle asset path");
	const cleaned = rel.replace(/[\u0000-\u0020]+/g, "");
	if (!cleaned) throw new Error("Empty bundle asset path");
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned) || cleaned.startsWith("//") || cleaned.startsWith("\\\\")) throw new Error(`Disallowed absolute or scheme-prefixed bundle path: ${rel}`);
	const trimmed = rel.trim();
	const baseObj = new URL(base);
	const resolved = new URL(trimmed.replace(/^\/+/, ""), baseObj);
	if (resolved.protocol !== "http:" && resolved.protocol !== "https:") throw new Error(`Disallowed bundle asset protocol: ${resolved.protocol}`);
	if (resolved.origin !== baseObj.origin) throw new Error(`Disallowed cross-origin bundle asset path: ${rel}`);
	const basePrefix = baseObj.pathname.endsWith("/") ? baseObj.pathname : `${baseObj.pathname}/`;
	if (!resolved.pathname.startsWith(basePrefix)) throw new Error(`Bundle asset path escapes bundle root: ${rel}`);
	return resolved.toString();
}
function activeAt(items, ms) {
	return items.find((item) => item.start_ms <= ms && ms < item.end_ms);
}
function sceneAt(items, ms) {
	return activeAt(items, ms) ?? (ms < (items[0]?.start_ms ?? 0) ? items[0] : items.at(-1));
}
function narrationTime(elapsedMs, cue, audio) {
	if (audio.seeking) return elapsedMs;
	if (audio.ended) return cue.end_ms;
	return Math.max(elapsedMs, Math.min(cue.end_ms, cue.start_ms + audio.currentTime * 1e3));
}
function advanceTime(ms, delta, cues, duration) {
	const next = cues.find((cue) => cue.start_ms > ms);
	return Math.min(duration, next?.start_ms ?? duration, ms + Math.max(0, delta));
}
function createPlayback(adapter) {
	let status = "loading";
	let elapsedMs = 0;
	let previous = 0;
	let frameId = 0;
	let rate = 1;
	let muted = false;
	let held = false;
	let pending;
	let active;
	let attempt = 0;
	let blocked = false;
	let autoPlay = false;
	let autoStartMs = 0;
	const failed = /* @__PURE__ */ new Set();
	const audio = new Audio();
	const clamp = (ms) => Math.min(adapter.duration, Math.max(0, Number(ms) || 0));
	let music;
	let musicAttempt = 0;
	let musicEnd = 0;
	let musicVolume = 1;
	let musicMuted = false;
	let checkMusicAt = 0;
	function updateMusicVolume() {
		if (!music) return;
		music.volume = audio.volume * musicVolume;
		music.muted = muted || musicMuted;
	}
	function blockPlayback() {
		const resetMs = autoPlay ? autoStartMs : elapsedMs;
		const rewound = resetMs !== elapsedMs;
		autoPlay = false;
		blocked = true;
		report("paused", resetMs, rewound);
		adapter.onPlaybackBlocked();
	}
	function syncMusic(seek = false) {
		if (!music || music.error) return;
		const running = status === "playing" && !held && !pending && elapsedMs < musicEnd;
		if (!running && !music.paused) {
			musicAttempt++;
			music.pause();
		}
		const target = Math.min(elapsedMs, musicEnd) / 1e3;
		const now = performance.now();
		if (seek || running && music.paused) {
			music.currentTime = target;
			checkMusicAt = now + 500;
		} else if (running && !music.seeking && now >= checkMusicAt) {
			if (Math.abs(target - music.currentTime) > .8 * rate) music.currentTime = target;
			checkMusicAt = now + 500;
		}
		if (running && music.paused && !music.ended) {
			music.playbackRate = rate;
			const id = ++musicAttempt;
			music.play().then(() => {
				if (id === musicAttempt) autoPlay = false;
			}).catch((error) => {
				if (id !== musicAttempt || error.name === "AbortError") return;
				if (error.name === "NotAllowedError" && status === "playing") blockPlayback();
			});
		}
	}
	function silence() {
		if (active) attempt++;
		pending = active = void 0;
		if (!audio.paused) audio.pause();
	}
	function start(cue, url) {
		active = cue;
		if (audio.src !== url) audio.src = url;
		audio.muted = muted;
		audio.playbackRate = rate;
		const target = Math.max(0, elapsedMs - cue.start_ms) / 1e3;
		if (audio.currentTime !== target) audio.currentTime = target;
		if (!audio.paused) return;
		const id = ++attempt;
		audio.play().then(() => {
			if (id === attempt) autoPlay = false;
		}).catch((error) => {
			if (id !== attempt || error.name === "AbortError") return;
			if (error.name === "NotAllowedError") {
				blockPlayback();
				return;
			}
			failed.add(cue.src);
			active = void 0;
		});
	}
	function sync(seek = false) {
		syncNarration(seek);
		syncMusic(seek);
	}
	function syncNarration(seek) {
		const running = status === "playing" && !held;
		const cue = running ? activeAt(adapter.cues, elapsedMs) : void 0;
		adapter.browserVoice?.(running && !muted && !cue ? elapsedMs : void 0, seek);
		if (!cue || failed.has(cue.src)) {
			const next = running && active && !cue ? adapter.cues.find((item) => item.start_ms > elapsedMs) : void 0;
			silence();
			if (next) {
				const source = adapter.source(next.src);
				if (typeof source === "string") audio.src = source;
				else source.catch(() => {});
			}
			return;
		}
		if (pending === cue) return;
		if (active === cue && !seek) return;
		if (active !== cue) silence();
		const source = adapter.source(cue.src);
		if (typeof source === "string") return start(cue, source);
		pending = cue;
		source.then((url) => {
			if (pending !== cue) return;
			pending = void 0;
			previous = performance.now();
			start(cue, url);
			syncMusic(true);
		}).catch(() => {
			if (pending !== cue) return;
			pending = void 0;
			failed.add(cue.src);
		});
	}
	function schedule() {
		if (!frameId && status === "playing" && !held) frameId = requestAnimationFrame(tick);
	}
	function tick(now) {
		frameId = 0;
		const delta = Math.max(0, now - previous) * rate;
		previous = now;
		if (!pending) {
			if (adapter.externalClock) elapsedMs = clamp(elapsedMs + delta);
			else if (active && !audio.error) elapsedMs = narrationTime(elapsedMs, active, audio);
			else {
				const musicDelta = music && !music.paused && !music.seeking && !music.error ? music.currentTime * 1e3 - elapsedMs : 0;
				const mediaMs = adapter.mediaTime?.(elapsedMs);
				const step = mediaMs === void 0 ? Math.max(delta, musicDelta) : mediaMs - elapsedMs;
				elapsedMs = advanceTime(elapsedMs, step, adapter.cues, adapter.duration);
			}
			if (!adapter.externalClock && elapsedMs >= adapter.duration) status = "ended";
			sync();
			adapter.frame();
		}
		schedule();
	}
	function position(state, ms, wait, seek = false) {
		cancelAnimationFrame(frameId);
		frameId = 0;
		status = state;
		elapsedMs = clamp(ms);
		held = wait;
		previous = performance.now();
		sync(seek);
		schedule();
	}
	function report(state, ms, seek = false) {
		position(state, ms, false, seek);
	}
	function hold(value) {
		if (held === value) return;
		held = value;
		previous = performance.now();
		if (value) {
			cancelAnimationFrame(frameId);
			frameId = 0;
		}
		sync();
		schedule();
	}
	return {
		get status() {
			return status;
		},
		get elapsedMs() {
			return elapsedMs;
		},
		get held() {
			return held;
		},
		get blocked() {
			return blocked;
		},
		get bufferingAudio() {
			return Boolean(pending);
		},
		get volume() {
			return audio.volume;
		},
		setVolume(value) {
			audio.volume = value;
		},
		get muted() {
			return muted;
		},
		get rate() {
			return rate;
		},
		setMuted(value) {
			muted = audio.muted = value;
			updateMusicVolume();
			sync();
		},
		block() {
			if (status === "playing") blockPlayback();
		},
		setRate(value) {
			rate = audio.playbackRate = value;
			if (music) {
				music.playbackRate = value;
				checkMusicAt = performance.now() + 500;
			}
		},
		setSoundtrack(track) {
			music?.pause();
			music = new Audio(track.src);
			musicEnd = track.duration_ms;
			musicVolume = track.volume;
			audio.addEventListener("volumechange", updateMusicVolume);
			updateMusicVolume();
		},
		setMusicVolume(value) {
			musicVolume = value;
			updateMusicVolume();
		},
		setMusicMuted(value) {
			musicMuted = value;
			updateMusicVolume();
		},
		report,
		hold,
		prepare(state, ms) {
			position(state, ms, true);
		},
		syncVoice() {
			sync();
		},
		play(options) {
			blocked = false;
			const ms = elapsedMs >= adapter.duration ? 0 : elapsedMs;
			autoPlay = Boolean(options?.auto && !muted);
			autoStartMs = ms;
			position("playing", ms, Boolean(adapter.mediaAt?.(ms)));
		},
		pause() {
			if (status === "playing") report("paused", elapsedMs);
		},
		seek(ms) {
			const target = clamp(ms);
			const state = status === "ended" && target < adapter.duration ? "paused" : status;
			position(state, target, state === "playing" && (held || Boolean(adapter.mediaAt?.(target))), true);
		}
	};
}
function formatTime(ms) {
	const total = Math.max(0, Math.floor(ms / 1e3));
	const h = Math.floor(total / 3600);
	const m = Math.floor(total % 3600 / 60);
	const s = String(total % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
function activeKeyframeAt(manifest, ms) {
	return manifest.frames.findLast((frame) => frame.at_ms <= ms) ?? manifest.frames[0];
}
function easeInOutCubic(t) {
	return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function cursorStateAt(manifest, ms) {
	const events = manifest.cursor;
	if (!events.length) return void 0;
	let prevIndex = -1;
	for (let i = 0; i < events.length; i++) if (events[i].at_ms <= ms) prevIndex = i;
	else break;
	const next = events[prevIndex + 1];
	const prev = prevIndex >= 0 ? events[prevIndex] : void 0;
	const GLIDE_MS = 280;
	const RIPPLE_MS = 420;
	let x;
	let y;
	if (!prev && next) {
		if (next.at_ms - ms > GLIDE_MS * 2) return void 0;
		x = next.x;
		y = next.y;
	} else if (prev && next) {
		const glideStart = Math.max(prev.at_ms, next.at_ms - GLIDE_MS);
		if (ms >= glideStart && next.at_ms > glideStart) {
			const t = easeInOutCubic((ms - glideStart) / (next.at_ms - glideStart));
			x = prev.x + (next.x - prev.x) * t;
			y = prev.y + (next.y - prev.y) * t;
		} else {
			x = prev.x;
			y = prev.y;
		}
	} else if (prev) {
		x = prev.x;
		y = prev.y;
	} else return;
	let clicking = false;
	let rippleProgress = 0;
	for (let i = prevIndex; i >= 0; i--) {
		const ev = events[i];
		if (ev.kind !== "click") continue;
		const dt = ms - ev.at_ms;
		if (dt >= 0 && dt <= RIPPLE_MS) {
			rippleProgress = dt / RIPPLE_MS;
			clicking = dt <= 140;
		}
		break;
	}
	return {
		x,
		y,
		clicking,
		rippleProgress
	};
}
function presentationTitles(presentation) {
	const opening = presentation.scenes?.[0];
	const chapter = presentation.chapters?.[0];
	const label = [
		opening?.card?.layout === "title" ? opening.card.title : void 0,
		presentation.branding?.title,
		opening?.title,
		chapter?.title !== chapter?.id ? chapter?.title : void 0,
		opening?.card?.title
	].find((value) => typeof value === "string" && value.trim())?.trim() || "Interactive video";
	return {
		label,
		page: label
	};
}
function startPosition(params, chapters, duration, saved) {
	const t = params.get("t");
	const scene = params.get("scene");
	const chapter = scene ? chapters.find((c) => c.id === scene) : void 0;
	if (t?.trim() && Number.isFinite(Number(t))) {
		const rawMs = Math.min(duration, Math.max(0, Number(t) * 1e3));
		if (chapter && Math.floor(chapter.start_ms / 1e3) === Math.floor(rawMs / 1e3)) return Math.min(duration, Math.max(rawMs, chapter.start_ms));
		return rawMs;
	}
	if (scene) return chapter?.start_ms ?? 0;
	return saved > 0 && saved < duration ? saved : 0;
}
function buildShareUrl(baseHref, state, options) {
	const url = new URL(baseHref);
	url.searchParams.delete("embed");
	url.searchParams.delete("autoplay");
	url.searchParams.delete("transcript");
	if (options.includeTime) {
		const sec = Math.max(0, Math.floor(state.elapsedMs / 1e3));
		const atChapterStart = Boolean(state.chapterId && state.chapterStartMs !== void 0 && Math.floor(state.chapterStartMs / 1e3) === sec);
		if (state.chapterId) url.searchParams.set("scene", state.chapterId);
		else url.searchParams.delete("scene");
		if (atChapterStart) url.searchParams.delete("t");
		else url.searchParams.set("t", String(sec));
	} else {
		url.searchParams.delete("scene");
		url.searchParams.delete("t");
	}
	if (options.includeCompanion) {
		url.searchParams.set("panel", state.panelOpen ? "1" : "0");
		if (state.panelOpen && state.tab !== "all") url.searchParams.set("tab", state.tab);
		else url.searchParams.delete("tab");
	} else {
		url.searchParams.delete("panel");
		url.searchParams.delete("tab");
	}
	if (options.includeCaptions && state.hasCaptions) url.searchParams.set("captions", state.captionsOn ? "1" : "0");
	else url.searchParams.delete("captions");
	return url.toString();
}
function viewerState(engine, params, changed) {
	const root = document.documentElement;
	const byId = (id) => document.getElementById(id);
	const read = (key) => {
		try {
			return localStorage.getItem("webvideo:" + key);
		} catch {
			return null;
		}
	};
	const save = (key, value) => {
		try {
			localStorage.setItem("webvideo:" + key, String(value));
		} catch {}
	};
	const option = (name) => params.get(name) ?? read(name);
	const volume = byId("volume");
	const speed = byId("rate-select");
	const theme = byId("theme");
	const accent = byId("accent");
	theme.value = option("theme") === "light" ? "light" : "dark";
	const hex = option("accent")?.replace(/^#/, "");
	if (hex && /^[a-f0-9]{6}$/i.test(hex)) accent.value = "#" + hex;
	function paint() {
		root.dataset.theme = theme.value;
		const [r, g, b] = accent.value.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255).map((x) => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
		root.style.setProperty("--svc-accent", accent.value);
		root.style.setProperty("--accent-ink", .2126 * r + .7152 * g + .0722 * b > .179 ? "#000" : "#fff");
	}
	paint();
	theme.onchange = () => {
		paint();
		save("theme", theme.value);
	};
	accent.oninput = () => {
		paint();
		save("accent", accent.value);
	};
	const gain = Number(option("volume") ?? 1);
	volume.value = String(Number.isFinite(gain) ? gain : 1);
	engine.setVolume(volume.valueAsNumber);
	volume.oninput = () => {
		engine.setVolume(volume.valueAsNumber);
		if (engine.muted && engine.volume) byId("mute-btn").click();
		save("volume", engine.volume);
		changed();
	};
	function setRate(raw) {
		const rate = Number(raw);
		if (!(rate >= .5 && rate <= 2)) return false;
		if (![...speed.options].some((o) => Number(o.value) === rate)) speed.add(new Option(rate + "×", String(rate)));
		speed.value = String(rate);
		engine.setRate(rate);
		return true;
	}
	if (!setRate(params.get("rate"))) setRate(read("rate"));
	speed.onchange = () => {
		setRate(speed.value);
		save("rate", engine.rate);
		changed();
	};
	const narrow = matchMedia("(max-width:720px)");
	function layout() {
		byId("compact-tools").hidden = !narrow.matches;
		byId(narrow.matches ? "volume-small" : "volume-slot").append(volume);
		byId(narrow.matches ? "speed-small" : "speed-slot").append(speed);
	}
	layout();
	narrow.addEventListener("change", layout);
	const divider = document.createElement("div");
	divider.id = "divider";
	divider.tabIndex = 0;
	divider.setAttribute("role", "separator");
	divider.setAttribute("aria-orientation", "vertical");
	divider.setAttribute("aria-label", "Companion width");
	byId("workspace").append(divider);
	function resize(width) {
		const px = Math.max(300, Math.min(innerWidth * .55, width));
		root.style.setProperty("--panel-width", px + "px");
		divider.setAttribute("aria-valuenow", String(Math.round(px / innerWidth * 100)));
	}
	resize(370);
	divider.onpointerdown = (e) => divider.setPointerCapture(e.pointerId);
	divider.onpointermove = (e) => {
		if (divider.hasPointerCapture(e.pointerId)) resize(innerWidth - e.clientX);
	};
	divider.onkeydown = (e) => {
		if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
		e.preventDefault();
		resize(byId("companion-host").offsetWidth + (e.key === "ArrowLeft" ? 24 : -24));
	};
	const trigger = byId("settings");
	const menu = byId("settings-menu");
	const shareTrigger = document.getElementById("share-btn");
	const shareMenu = document.getElementById("share-menu");
	let onShareOpen;
	trigger.setAttribute("aria-controls", menu.id);
	trigger.setAttribute("aria-expanded", "false");
	if (shareTrigger && shareMenu) {
		shareTrigger.setAttribute("aria-controls", shareMenu.id);
		shareTrigger.setAttribute("aria-expanded", "false");
	}
	function close(focus = true) {
		if (menu.hidden) return;
		menu.hidden = true;
		trigger.setAttribute("aria-expanded", "false");
		if (focus) trigger.focus();
	}
	function closeShare(focus = true) {
		if (!shareMenu || !shareTrigger || shareMenu.hidden) return;
		shareMenu.hidden = true;
		shareTrigger.setAttribute("aria-expanded", "false");
		if (focus) shareTrigger.focus();
	}
	trigger.onclick = () => {
		if (!menu.hidden) return close();
		closeShare(false);
		menu.hidden = false;
		trigger.setAttribute("aria-expanded", "true");
		menu.querySelector("button:not([hidden]),input,select")?.focus();
	};
	if (shareTrigger && shareMenu) shareTrigger.onclick = () => {
		if (!shareMenu.hidden) return closeShare();
		close(false);
		shareMenu.hidden = false;
		shareTrigger.setAttribute("aria-expanded", "true");
		onShareOpen?.();
		shareMenu.querySelector("button:not([hidden]),input")?.focus();
	};
	document.addEventListener("pointerdown", (e) => {
		const node = e.target;
		if (!menu.contains(node) && !trigger.contains(node)) close(false);
		if (shareMenu && shareTrigger && !shareMenu.contains(node) && !shareTrigger.contains(node)) closeShare(false);
	});
	menu.addEventListener("click", (e) => {
		if (e.target.closest("button")) close();
	}, true);
	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			close();
			closeShare();
		}
	});
	let panelBeforeCinema = false;
	byId("cinema").onclick = (e) => {
		const on = root.classList.toggle("cinema");
		e.currentTarget.setAttribute("aria-pressed", String(on));
		if (on) panelBeforeCinema = byId("workspace").classList.contains("panel-open");
		if (panelBeforeCinema && on === byId("workspace").classList.contains("panel-open")) byId("tr-btn").click();
	};
	byId("shortcuts").onclick = () => byId("guide").showModal();
	let timer = 0;
	let playing = false;
	function wake() {
		root.classList.remove("idle");
		clearTimeout(timer);
		if (playing) timer = window.setTimeout(() => {
			if (menu.hidden && (!shareMenu || shareMenu.hidden) && !document.querySelector("dialog[open], #footer :focus-visible, #footer .dragging")) root.classList.add("idle");
		}, engine.elapsedMs < 5e3 ? 5e3 : 2800);
	}
	for (const event of [
		"pointermove",
		"pointerdown",
		"keydown",
		"focusin",
		"focusout",
		"touchstart"
	]) document.addEventListener(event, wake, {
		passive: true,
		capture: true
	});
	const play = byId("play-btn");
	const mute = byId("mute-btn");
	function label(button, alt, text) {
		if (button.title === text && button.getAttribute("aria-label") === text) return;
		button.classList.toggle("alternate", alt);
		button.title = text;
		button.setAttribute("aria-label", text);
	}
	let positionKey = "";
	let lastSaved = -1;
	function persist(force = false) {
		if (!positionKey || engine.status === "loading" || engine.status === "error") return;
		const second = Math.floor(engine.elapsedMs / 1e3);
		if (!force && second === lastSaved) return;
		lastSaved = second;
		save(positionKey, engine.status === "ended" ? 0 : engine.elapsedMs);
	}
	window.addEventListener("pagehide", () => persist(true));
	for (const [id, key] of [["cc-btn", "captions"], ["tr-btn", "panel"]]) byId(id).addEventListener("click", () => queueMicrotask(() => save(key, byId(id).getAttribute("aria-pressed") === "true")));
	return {
		setRate,
		onShare(fn) {
			onShareOpen = fn;
		},
		captions: ![
			"0",
			"false",
			"off"
		].includes(option("captions") ?? ""),
		panel: [
			"1",
			"true",
			"open"
		].includes(params.get("panel") ?? params.get("transcript") ?? read("panel") ?? String(!matchMedia("(max-width:960px)").matches && window.parent === window && !["1", "true"].includes(params.get("embed") ?? ""))),
		restore(id, chapters, duration) {
			positionKey = "position:" + JSON.stringify([id, chapters.map((c) => c.id)]);
			return startPosition(params, chapters, duration, Number(read(positionKey)));
		},
		logo(src) {
			const img = byId("viewer-logo");
			img.onload = () => {
				img.hidden = false;
			};
			img.src = src;
		},
		update() {
			const active = engine.status === "playing";
			persist(active !== playing);
			if (playing !== active) {
				playing = active;
				wake();
			}
			label(play, active, active ? "Pause" : "Play");
			if (!mute.disabled) label(mute, engine.muted, engine.muted ? "Unmute" : "Mute");
		}
	};
}
function bindControls(controls) {
	const doc = document;
	const page = doc.documentElement;
	const current = () => doc.fullscreenElement || doc.webkitFullscreenElement;
	const supported = doc.fullscreenEnabled || doc.webkitFullscreenEnabled;
	function refresh() {
		for (const [button, target] of [[controls.full, page], [controls.slides, controls.stage]]) {
			if (!button) continue;
			button.hidden = !supported;
			const active = current() === target;
			button.classList.toggle("alternate", active);
			button.setAttribute("aria-pressed", String(active));
			button.title = target === page ? active ? "Exit fullscreen (F)" : "Fullscreen with companion (F)" : active ? "Exit stage-only fullscreen (S)" : "Stage-only fullscreen (S)";
			button.setAttribute("aria-label", button.title);
		}
	}
	async function fullscreen(target) {
		if (!supported) return;
		try {
			const previous = current();
			if (previous) {
				if (doc.exitFullscreen) await doc.exitFullscreen();
				else doc.webkitExitFullscreen?.();
			}
			if (previous !== target) {
				if (target === page) controls.showPanel();
				if (target.requestFullscreen) await target.requestFullscreen();
				else target.webkitRequestFullscreen?.();
			}
		} catch {}
		refresh();
	}
	refresh();
	controls.full?.addEventListener("click", () => void fullscreen(page));
	controls.slides?.addEventListener("click", () => void fullscreen(controls.stage));
	doc.addEventListener("fullscreenchange", refresh);
	doc.addEventListener("webkitfullscreenchange", refresh);
	function shortcut(key, code) {
		switch (code === "Space" ? "space" : key.toLowerCase()) {
			case "?":
				document.getElementById("shortcuts").click();
				break;
			case "space":
				controls.toggle();
				break;
			case "arrowleft":
				controls.skip(-5e3);
				break;
			case "arrowright":
				controls.skip(5e3);
				break;
			case "c":
				controls.captions();
				break;
			case "m":
				controls.mute();
				break;
			case "f":
				fullscreen(page);
				break;
			case "s":
				fullscreen(controls.stage);
				break;
			case "t":
				controls.panel();
				break;
			case "[":
				controls.chapter(-1);
				break;
			case "]":
				controls.chapter(1);
				break;
			case "/":
				controls.search();
				break;
			case "r":
				if (!controls.reload) return false;
				controls.reload();
				break;
			default: return false;
		}
		return true;
	}
	window.addEventListener("keydown", (event) => {
		if (doc.querySelector("dialog[open]") || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target;
		if (target?.isContentEditable || target?.matches?.("input, textarea, select")) return;
		if (event.code === "Space" && target?.closest?.("button, a, summary, [role=\"button\"], [role=\"tab\"]")) return;
		if (shortcut(event.key, event.code)) event.preventDefault();
	});
	return shortcut;
}
function assetUrl(rel) {
	return resolveScopedBundleUrl(rel, rootBase);
}
function activeSceneAt(ms) {
	return sceneAt(bundle?.scenes ?? [], ms);
}
function overlayOpacityAt(overlay, ms) {
	for (const hidden of overlay.hidden) if (ms >= hidden.start_ms && ms < hidden.end_ms) return 0;
	let factor = 0;
	for (const interval of overlay.visible) {
		if (ms < interval.start_ms || ms >= interval.end_ms) continue;
		let alpha = 1;
		if (interval.fade_in_ms > 0 && ms - interval.start_ms < interval.fade_in_ms) alpha = Math.min(alpha, Math.max(0, (ms - interval.start_ms) / interval.fade_in_ms));
		if (interval.fade_out_ms > 0 && interval.end_ms - ms < interval.fade_out_ms) alpha = Math.min(alpha, Math.max(0, (interval.end_ms - ms) / interval.fade_out_ms));
		if (alpha > factor) factor = alpha;
	}
	return factor * overlay.opacity;
}
function measureText(font, text) {
	ctx.font = font;
	return ctx.measureText(text).width;
}
function effectsAt(sceneId, geometry) {
	return sceneEffectsAt(sceneId, engine.elapsedMs, bundle.viewport, bundle.schedule.annotations, bundle.schedule.camera ?? [], measureText, geometry);
}
function installSoundtrack(track) {
	engine.setSoundtrack({
		...track,
		src: assetUrl(track.src)
	});
	const button = document.createElement("button");
	button.type = "button";
	button.className = "sv-btn";
	button.id = "music-btn";
	button.textContent = "♫";
	button.title = "Background music";
	button.setAttribute("aria-label", button.title);
	const panel = document.createElement("div");
	panel.id = "music-panel";
	panel.popover = "auto";
	panel.innerHTML = "<label>Music volume <input type=\"range\" min=\"0\" max=\"1\" step=\"0.001\" id=\"music-volume\"></label><label><input type=\"checkbox\" id=\"music-mute\"> Mute music</label>";
	button.popoverTargetElement = panel;
	muteBtn.before(button);
	document.getElementById("footer").append(panel);
	const volume = panel.querySelector("#music-volume");
	const mute = panel.querySelector("#music-mute");
	volume.value = String(track.volume);
	volume.oninput = () => {
		engine.setMusicVolume(volume.valueAsNumber);
		if (volume.valueAsNumber && mute.checked) mute.click();
	};
	mute.onchange = () => engine.setMusicMuted(mute.checked);
}
function ensureAudioCue(src) {
	if (audioUrls.has(src)) return Promise.resolve(audioUrls.get(src));
	let pending = audioPromises.get(src);
	if (!pending) {
		pending = fetch(assetUrl(src)).then((res) => {
			if (!res.ok) throw new Error(`Narration audio unavailable: ${src}`);
			return res.blob();
		}).then((blob) => {
			const blobUrl = URL.createObjectURL(blob);
			audioUrls.set(src, blobUrl);
			return blobUrl;
		}).catch((err) => {
			audioPromises.delete(src);
			throw err;
		});
		audioPromises.set(src, pending);
	}
	return pending;
}
function buildDiagramSvgElement(markup) {
	const svg = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
	if (!svg || svg.tagName.toLowerCase() !== "svg") return null;
	return sanitizeSvgElement(document.importNode(svg, true));
}
function ensureDiagramImage(svgUrl, markup, title) {
	const existing = diagramImageCache.get(svgUrl);
	if (existing) return Promise.resolve(existing);
	const adopted = buildDiagramSvgElement(markup);
	if (!adopted) return Promise.resolve(null);
	const image = new Image();
	image.alt = title || "Diagram";
	const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(adopted));
	return new Promise((resolveImg) => {
		const finish = () => {
			diagramImageCache.set(svgUrl, image);
			resolveImg(image);
		};
		image.onload = () => {
			if (typeof image.decode === "function") image.decode().catch(() => {}).finally(finish);
			else finish();
		};
		image.onerror = () => resolveImg(null);
		image.src = src;
	});
}
function ensureDiagramSvg(svgUrl, title) {
	const cached = diagramSvgCache.get(svgUrl);
	if (cached) return externalHost ? ensureDiagramImage(svgUrl, cached, title).then(() => cached) : Promise.resolve(cached);
	const existing = diagramSvgPromises.get(svgUrl);
	if (existing) return existing;
	const pending = fetch(svgUrl).then((res) => res.ok ? res.text() : "").then(async (markup) => {
		if (!markup) {
			diagramSvgPromises.delete(svgUrl);
			return "";
		}
		diagramSvgCache.set(svgUrl, markup);
		if (externalHost) await ensureDiagramImage(svgUrl, markup, title);
		diagramSvgPromises.delete(svgUrl);
		return markup;
	}).catch(() => {
		diagramSvgPromises.delete(svgUrl);
		return "";
	});
	diagramSvgPromises.set(svgUrl, pending);
	return pending;
}
function ensureFrameImage(src) {
	if (prefetchedFrames.has(src)) return Promise.resolve();
	prefetchedFrames.add(src);
	return new Promise((resolveImg) => {
		const img = new Image();
		img.onload = () => {
			if (typeof img.decode === "function") img.decode().catch(() => {}).finally(resolveImg);
			else resolveImg();
		};
		img.onerror = () => resolveImg();
		img.src = assetUrl(src);
	});
}
function loadDeck(deckUrl) {
	if (activeDeckSrc === deckUrl) return;
	activeDeckSrc = deckUrl;
	deckFrameLoaded = false;
	lastDeckStepKey = "";
	appliedDeckStepKey = "";
	initialDeckSynced = false;
	clearTimeout(initialDeckRevealTimer);
	lastDeckMediaSignature = "";
	invalidateRemoteDeckGeometry();
	deckFrame.onload = () => {
		deckFrameLoaded = true;
		clearTimeout(initialDeckRevealTimer);
		initialDeckRevealTimer = window.setTimeout(() => {
			if (!initialDeckSynced) {
				initialDeckSynced = true;
				if (bundle) render();
			}
		}, 600);
		if (activeSceneAt(engine.elapsedMs)?.kind !== "html-deck") return;
		pendingDeckSeek = engine.elapsedMs > 0;
		render();
	};
	deckFrame.src = deckUrl;
}
function prefetchAround(ms) {
	if (!bundle?.scenes?.length) return;
	const active = activeSceneAt(ms);
	const activeIdx = active ? bundle.scenes.findIndex((s) => s.id === active.id) : 0;
	const startIdx = Math.max(0, activeIdx);
	const endIdx = Math.min(bundle.scenes.length - 1, startIdx + 2);
	const windowStart = bundle.scenes[startIdx].start_ms;
	const windowEnd = bundle.scenes[endIdx].end_ms;
	for (const cue of bundle.audio ?? []) if (cue.end_ms >= windowStart && cue.start_ms <= windowEnd) ensureAudioCue(cue.src).catch(() => {});
	for (let i = startIdx; i <= endIdx; i++) {
		const sc = bundle.scenes[i];
		if (sc.kind === "html-deck" && !activeDeckSrc && active?.kind !== "html-deck") loadDeck(assetUrl(sc.src));
		if (sc.kind === "diagram") ensureDiagramSvg(assetUrl(sc.svg), sc.title);
		if (sc.kind === "webapp-keyframes") {
			const manifest = flowManifests.get(sc.manifest);
			if (manifest) {
				for (const frame of manifest.frames ?? []) if (frame.at_ms >= sc.start_ms && frame.at_ms <= sc.end_ms) ensureFrameImage(frame.src);
			}
		}
	}
}
function deckStateAt(ms) {
	const slides = bundle?.deck?.slides ?? [];
	const slideIndexById = new Map(slides.map((s) => [s.id, s.index]));
	let slideIdx = 1;
	let click = 0;
	let lastVisualStartMs = 0;
	for (const item of bundle?.schedule?.actions ?? []) {
		if (item.start_ms > ms) break;
		if (item.action.type === "slide") {
			const target = item.action.target;
			slideIdx = slideIndexById.get(target) ?? (Number(target.replace(/^slide-/, "")) || slideIdx);
			click = 0;
			lastVisualStartMs = item.start_ms;
		} else if (item.action.type === "reveal") {
			click = item.action.click;
			lastVisualStartMs = item.start_ms;
		}
	}
	return {
		index: slideIdx,
		click,
		elapsedSinceVisualMs: Math.max(0, ms - lastVisualStartMs)
	};
}
function mediaPlayAt(sceneId, ms) {
	let active = null;
	let first = null;
	for (const item of bundle?.schedule?.actions ?? []) {
		if (item.scene !== sceneId || item.action.type !== "play") continue;
		if (!first) first = item;
		if (ms >= item.start_ms && ms < item.end_ms) {
			active = item;
			break;
		}
		if (item.start_ms <= ms) active = item;
	}
	const chosen = active ?? first;
	if (!chosen) return null;
	const rate = chosen.action.rate ?? 1;
	const trimStart = chosen.action.trim_start_ms ?? 0;
	const offset = Math.max(0, Math.min(ms, chosen.end_ms) - chosen.start_ms);
	const frozen = ms < chosen.start_ms || ms >= chosen.end_ms;
	return {
		id: chosen.id,
		endMs: chosen.end_ms,
		sourceSec: (trimStart + offset * rate) / 1e3,
		rate,
		audio: chosen.action.audio ?? "source",
		volume: chosen.action.volume ?? 1,
		frozen
	};
}
function postState(force = false) {
	if (window.parent === window) return;
	if (!force && engine.status === lastPostedStatus && Math.abs(engine.elapsedMs - lastPostedMs) < 150) return;
	lastPostedStatus = engine.status;
	lastPostedMs = engine.elapsedMs;
	const scene = activeSceneAt(engine.elapsedMs);
	window.parent.postMessage({
		type: "webvideo-embed-state",
		status: engine.status,
		elapsedMs: Math.round(engine.elapsedMs),
		durationMs: bundle?.duration_ms ?? 0,
		sceneId: scene?.id ?? "",
		playbackRate: engine.rate,
		muted: engine.muted
	}, "*");
}
function postEvent(eventName, detail) {
	if (window.parent === window) return;
	window.parent.postMessage({
		type: "webvideo-embed-event",
		event: eventName,
		detail
	}, "*");
}
let resizeRenderRaf = 0;
function scheduleLayoutRender() {
	if (!bundle) return;
	invalidateRemoteDeckGeometry();
	if (resizeRenderRaf) cancelAnimationFrame(resizeRenderRaf);
	resizeRenderRaf = requestAnimationFrame(() => {
		resizeRenderRaf = 0;
		if (bundle) render();
	});
}
if (typeof ResizeObserver === "function") new ResizeObserver(scheduleLayoutRender).observe(stageEl);
window.addEventListener("resize", scheduleLayoutRender);
function setPanelOpen(next) {
	panelOpen = Boolean(next);
	workspaceEl.classList.toggle("panel-open", panelOpen);
	trBtn.setAttribute("aria-pressed", String(panelOpen));
	scheduleLayoutRender();
}
function jumpChapter(delta) {
	if (!chapters.length) return;
	const active = activeChapterAt(chapters, engine.elapsedMs) ?? chapters[0];
	const idx = chapters.findIndex((c) => c.id === active.id);
	const nextIdx = Math.max(0, Math.min(chapters.length - 1, idx + delta));
	if (nextIdx !== idx) seek(chapters[nextIdx].start_ms);
}
function render() {
	if (!bundle) return;
	timeLabel.textContent = `${formatTime(engine.elapsedMs)} / ${formatTime(bundle.duration_ms)}`;
	scrubberUi?.update(engine.elapsedMs);
	companionUi?.update(engine.elapsedMs, engine.status === "playing");
	viewer.update();
	ccBtn.setAttribute("aria-pressed", String(captionsOn));
	trBtn.setAttribute("aria-pressed", String(panelOpen));
	if (shareMenu && !shareMenu.hidden) refreshShareMenu();
	const scene = activeSceneAt(engine.elapsedMs);
	if (scene && scene.id !== lastPrefetchSceneId) {
		lastPrefetchSceneId = scene.id;
		prefetchAround(engine.elapsedMs);
	}
	if (controlsHidden && stageEl.ariaLabel !== playBtn.ariaLabel) stageEl.ariaLabel = playBtn.ariaLabel;
	const showHero = !controlsHidden && !hasInteracted && (engine.status === "ready" || engine.blocked);
	if (heroPlayBtn) heroPlayBtn.style.display = showHero ? "flex" : "none";
	if (!scene || scene.kind !== "media") {
		activeMediaAction = "";
		mediaVideo.style.display = "none";
		if (!mediaVideo.paused) mediaVideo.pause();
		engine.hold(false);
	}
	if (!scene || scene.kind !== "html-deck") {
		deckFrame.style.visibility = "hidden";
		syncHtmlDeckMedia(false);
	}
	const activeCh = activeChapterAt(chapters, engine.elapsedMs);
	if (activeCh) {
		const idx = chapters.findIndex((c) => c.id === activeCh.id);
		chapterPill.textContent = `${String(activeCh.index).padStart(2, "0")}/${String(chapters.length).padStart(2, "0")} · ${activeCh.title} ▾`;
		prevChBtn.disabled = idx <= 0;
		nextChBtn.disabled = idx >= chapters.length - 1;
		if (activeCh.id !== lastChapterId) {
			lastChapterId = activeCh.id;
			postEvent("chapter", {
				sceneId: activeCh.id,
				index: activeCh.index,
				title: activeCh.title,
				startMs: activeCh.start_ms
			});
		}
	}
	const caption = captionsOn ? activeAt(bundle.captions?.cues ?? [], engine.elapsedMs) : void 0;
	if (caption) {
		captionsEl.textContent = caption.text;
		captionsEl.style.display = "block";
	} else captionsEl.style.display = "none";
	for (const overlay of bundle.overlays ?? []) {
		const node = overlayNodes.get(overlay.id);
		if (!node) continue;
		const opacity = overlayOpacityAt(overlay, engine.elapsedMs);
		node.style.opacity = String(opacity);
		node.style.display = opacity > .001 ? "block" : "none";
	}
	if (bundle.branding) {
		const activeBranding = brandingAtTime(bundle.branding, engine.elapsedMs);
		if (activeBranding !== lastBrandingScene) {
			lastBrandingScene = activeBranding;
			const vp = bundle.viewport;
			const layout = computeStageLayout(vp, activeBranding);
			if (layout.framed && activeBranding) {
				stageEl.style.background = activeBranding.background;
				stageContent.style.left = `${layout.content.x / vp.width * 100}%`;
				stageContent.style.top = `${layout.content.y / vp.height * 100}%`;
				stageContent.style.width = `${layout.content.width / vp.width * 100}%`;
				stageContent.style.height = `${layout.content.height / vp.height * 100}%`;
				stageContent.style.borderRadius = `${layout.radiusPx / vp.height * 100}%`;
				stageContent.style.boxShadow = "0 18px 48px rgba(0, 0, 0, 0.45)";
			} else {
				stageEl.style.background = "";
				stageContent.style.left = "0";
				stageContent.style.top = "0";
				stageContent.style.width = "100%";
				stageContent.style.height = "100%";
				stageContent.style.borderRadius = "";
				stageContent.style.boxShadow = "";
			}
			if (brandingCanvas.width !== vp.width) brandingCanvas.width = vp.width;
			if (brandingCanvas.height !== vp.height) brandingCanvas.height = vp.height;
			brandingCtx.clearRect(0, 0, vp.width, vp.height);
			if (activeBranding?.visible) paintBrandingChrome(brandingCtx, vp, activeBranding, brandingLogo, measureText);
		}
	}
	if (scene && scene.kind === "card") {
		frameImg.style.display = "none";
		cursorWrap.style.display = "none";
		diagramContainer.style.display = "none";
		cardCanvas.style.display = "block";
		const w = bundle.viewport.width;
		const h = bundle.viewport.height;
		if (cardCanvas.width !== w) cardCanvas.width = w;
		if (cardCanvas.height !== h) cardCanvas.height = h;
		resetOverlayCanvases(w, h);
		cardCtx.clearRect(0, 0, w, h);
		paintCard(cardCtx, bundle.viewport, scene.card, bundle.branding, brandingLogo, measureText);
		const effects = effectsAt(scene.id);
		const view = activeViewTransform(effects, engine.elapsedMs);
		if (view) {
			const { content: c, source: s, scale } = view;
			zoomLayer.style.transform = `translate(${c.x / w * 100}%, ${c.y / h * 100}%) scale(${scale}) translate(${-s.x / w * 100}%, ${-s.y / h * 100}%)`;
		} else zoomLayer.style.transform = "";
		if (effects.length) {
			if (hasActiveSpotlight(effects, engine.elapsedMs)) paintSpotlightMask(cardCtx, effects, engine.elapsedMs, ensureCardSpotlightScratch(w, h));
			for (const group of groupEffectsByBlend(effects, engine.elapsedMs)) {
				cardCtx.save();
				cardCtx.globalCompositeOperation = group.blend === "darken" ? "darken" : "source-over";
				paintPrimitives(cardCtx, group.primitives, { backdrop: true });
				cardCtx.restore();
			}
			if (hasActiveArrow(effects, engine.elapsedMs)) paintArrows(cardCtx, effects, engine.elapsedMs);
			if (hasActiveStamp(effects, engine.elapsedMs)) paintStamps(cardCtx, effects, engine.elapsedMs);
			if (hasActiveLaser(effects, engine.elapsedMs)) paintLasers(cardCtx, effects, engine.elapsedMs);
		}
	} else if (scene && scene.kind === "media") {
		frameImg.style.display = "none";
		cardCanvas.style.display = "none";
		diagramContainer.style.display = "none";
		cursorWrap.style.display = "none";
		mediaVideo.style.display = "block";
		const mediaUrl = assetUrl(scene.src);
		if (activeMediaSrc !== mediaUrl) {
			activeMediaSrc = mediaUrl;
			mediaLoadFailed = false;
			pendingMediaSeekSec = null;
			mediaVideo.src = mediaUrl;
		}
		const playState = mediaPlayAt(scene.id, engine.elapsedMs);
		if (playState) {
			const targetRate = Math.max(.25, Math.min(4, playState.rate * engine.rate));
			if (Math.abs(mediaVideo.playbackRate - targetRate) > .01) mediaVideo.playbackRate = targetRate;
			const shouldMute = engine.muted || playState.audio === "muted" || playState.frozen;
			setMediaAudioGain(shouldMute, playState.volume * engine.volume);
			const continuing = activeMediaAction === playState.id && engine.status === "playing" && !playState.frozen;
			activeMediaAction = playState.id;
			if (mediaVideo.readyState >= 1) {
				pendingMediaSeekSec = null;
				if (Math.abs(mediaVideo.currentTime - playState.sourceSec) > (continuing ? .3 : .06)) mediaVideo.currentTime = playState.sourceSec;
			} else pendingMediaSeekSec = playState.sourceSec;
			const needVideoBuffer = engine.status === "playing" && !playState.frozen && !mediaLoadFailed && (mediaVideo.readyState < 3 || mediaVideo.seeking);
			engine.hold(needVideoBuffer);
			if (!needVideoBuffer && engine.status === "playing" && !engine.bufferingAudio && !playState.frozen) {
				if (mediaVideo.paused) mediaVideo.play().catch((err) => {
					if (err?.name === "NotAllowedError" && !shouldMute) engine.block();
				});
			} else if (!mediaVideo.paused) mediaVideo.pause();
		} else {
			engine.hold(false);
			if (!mediaVideo.paused) mediaVideo.pause();
		}
		const w = bundle.viewport.width;
		const h = bundle.viewport.height;
		resetOverlayCanvases(w, h);
		const effects = effectsAt(scene.id);
		const view = activeViewTransform(effects, engine.elapsedMs);
		if (view) {
			const { content: c, source: s, scale } = view;
			zoomLayer.style.transform = `translate(${c.x / w * 100}%, ${c.y / h * 100}%) scale(${scale}) translate(${-s.x / w * 100}%, ${-s.y / h * 100}%)`;
		} else zoomLayer.style.transform = "";
		if (effects.length) {
			const needsDarkenBackdrop = effects.some((eff) => (eff.effect === "highlight" || eff.effect === "underline") && eff.appearance?.blend === "darken");
			let hasBackdrop = false;
			if (needsDarkenBackdrop && mediaVideo.readyState >= 2 && mediaVideo.videoWidth > 0 && mediaVideo.videoHeight > 0) {
				ctx.fillStyle = "#000000";
				ctx.fillRect(0, 0, w, h);
				const fitScale = Math.min(w / mediaVideo.videoWidth, h / mediaVideo.videoHeight);
				const dw = mediaVideo.videoWidth * fitScale;
				const dh = mediaVideo.videoHeight * fitScale;
				ctx.drawImage(mediaVideo, (w - dw) / 2, (h - dh) / 2, dw, dh);
				hasBackdrop = true;
			}
			if (hasActiveSpotlight(effects, engine.elapsedMs)) paintSpotlightMask(ctx, effects, engine.elapsedMs);
			for (const group of groupEffectsByBlend(effects, engine.elapsedMs)) {
				ctx.save();
				ctx.globalCompositeOperation = group.blend === "darken" ? "darken" : "source-over";
				paintPrimitives(ctx, group.primitives, { backdrop: hasBackdrop });
				ctx.restore();
			}
			if (hasActiveArrow(effects, engine.elapsedMs)) paintArrows(ctx, effects, engine.elapsedMs);
			if (hasActiveStamp(effects, engine.elapsedMs)) paintStamps(ctx, effects, engine.elapsedMs);
			if (hasActiveLaser(effects, engine.elapsedMs)) paintLasers(ctx, effects, engine.elapsedMs);
		}
	} else if (scene && scene.kind === "html-deck") {
		frameImg.style.display = "none";
		cardCanvas.style.display = "none";
		diagramContainer.style.display = "none";
		cursorWrap.style.display = "none";
		let deckUrl;
		try {
			deckUrl = assetUrl(scene.src);
		} catch (err) {
			deckFrame.style.visibility = "hidden";
			engine.report("error", engine.elapsedMs);
			banner.textContent = err instanceof Error ? err.message : String(err);
			banner.style.display = "block";
			postState(true);
			return;
		}
		loadDeck(deckUrl);
		const st = deckStateAt(engine.elapsedMs);
		const key = `${st.index}:${st.click}`;
		if (key === "1:0" && deckFrameLoaded) {
			initialDeckSynced = true;
			clearTimeout(initialDeckRevealTimer);
		}
		deckFrame.style.visibility = initialDeckSynced ? "visible" : "hidden";
		if (deckFrameLoaded) {
			if (key !== lastDeckStepKey || pendingDeckSeek) {
				const isSeek = pendingDeckSeek;
				const isPlaying = Boolean(engine.status === "playing" && !engine.bufferingAudio && !engine.held);
				lastDeckStepKey = key;
				pendingDeckSeek = false;
				deckFrame.contentWindow?.postMessage({
					type: "slidevideo-html-deck-step",
					index: st.index,
					click: st.click,
					seek: isSeek,
					elapsedSinceVisualMs: st.elapsedSinceVisualMs,
					playing: isPlaying
				}, new URL(rootBase).origin);
			}
			syncHtmlDeckMedia(true);
		}
		const w = bundle.viewport.width;
		const h = bundle.viewport.height;
		const rawSceneId = baseDeckSceneId(scene.id);
		resetOverlayCanvases(w, h);
		const effects = effectsAt(rawSceneId, deckFrameLoaded ? measureHtmlDeckGeometry(scene, engine.elapsedMs) : []);
		const view = activeViewTransform(effects, engine.elapsedMs);
		if (view) {
			const { content: c, source: s, scale } = view;
			zoomLayer.style.transform = `translate(${c.x / w * 100}%, ${c.y / h * 100}%) scale(${scale}) translate(${-s.x / w * 100}%, ${-s.y / h * 100}%)`;
		} else zoomLayer.style.transform = "";
		if (effects.length) paintOverlayEffects(effects, engine.elapsedMs);
	} else if (scene && scene.kind === "diagram") {
		frameImg.style.display = "none";
		cardCanvas.style.display = "none";
		cursorWrap.style.display = "none";
		diagramContainer.style.display = "flex";
		const diagramBg = scene.theme === "dark" ? "#121212" : "#ffffff";
		const svgUrl = assetUrl(scene.svg);
		if (activeDiagramSvg !== svgUrl) {
			activeDiagramSvg = svgUrl;
			const mountSvg = (markup) => {
				diagramContainer.style.background = diagramBg;
				if (externalHost) {
					const cachedImg = diagramImageCache.get(svgUrl);
					if (cachedImg) {
						diagramContainer.replaceChildren(cachedImg);
						return;
					}
					ensureDiagramImage(svgUrl, markup, scene.title).then((img) => {
						if (img && activeDiagramSvg === svgUrl) {
							diagramContainer.style.background = diagramBg;
							diagramContainer.replaceChildren(img);
						}
					});
					return;
				}
				const adopted = buildDiagramSvgElement(markup);
				if (adopted) diagramContainer.replaceChildren(adopted);
			};
			const cached = diagramSvgCache.get(svgUrl);
			if (cached) mountSvg(cached);
			else {
				if (!diagramContainer.childElementCount) diagramContainer.style.background = diagramBg;
				ensureDiagramSvg(svgUrl, scene.title).then((markup) => {
					if (markup && activeDiagramSvg === svgUrl) mountSvg(markup);
				});
			}
		} else diagramContainer.style.background = diagramBg;
		const w = bundle.viewport.width;
		const h = bundle.viewport.height;
		resetOverlayCanvases(w, h);
		const geometry = scene.annotation_geometry || [];
		const effects = effectsAt(scene.id, geometry);
		const view = activeViewTransform(effects, engine.elapsedMs);
		if (view) {
			const { content: c, source: s, scale } = view;
			zoomLayer.style.transform = `translate(${c.x / w * 100}%, ${c.y / h * 100}%) scale(${scale}) translate(${-s.x / w * 100}%, ${-s.y / h * 100}%)`;
		} else zoomLayer.style.transform = "";
		if (effects.length) paintOverlayEffects(effects, engine.elapsedMs);
	} else if (scene && scene.kind === "webapp-keyframes") {
		frameImg.style.display = "block";
		cardCanvas.style.display = "none";
		diagramContainer.style.display = "none";
		const manifest = flowManifests.get(scene.manifest);
		if (manifest) {
			const frame = activeKeyframeAt(manifest, engine.elapsedMs);
			if (frame) {
				const src = assetUrl(frame.src);
				if (frameImg.src !== src) frameImg.src = src;
			}
			const w = manifest.viewport.width;
			const h = manifest.viewport.height;
			resetOverlayCanvases(w, h);
			const effects = effectsAt(scene.id, manifest.annotation_geometry);
			const view = activeViewTransform(effects, engine.elapsedMs);
			if (view) {
				const { content: c, source: s, scale } = view;
				zoomLayer.style.transform = `translate(${c.x / w * 100}%, ${c.y / h * 100}%) scale(${scale}) translate(${-s.x / w * 100}%, ${-s.y / h * 100}%)`;
			} else zoomLayer.style.transform = "";
			if (effects.length) paintOverlayEffects(effects, engine.elapsedMs);
			const cursor = cursorStateAt(manifest, engine.elapsedMs);
			if (cursor) {
				cursorWrap.style.display = "block";
				cursorWrap.style.left = `${cursor.x * 100}%`;
				cursorWrap.style.top = `${cursor.y * 100}%`;
				cursorPath.setAttribute("fill", manifest.cursor_color || "#785cbe");
				if (cursor.rippleProgress > 0) {
					cursorRipple.style.display = "block";
					cursorRipple.style.borderColor = manifest.cursor_color || "#785cbe";
					cursorRipple.style.transform = `translate(-50%, -50%) scale(${.4 + cursor.rippleProgress * 1.8})`;
					cursorRipple.style.opacity = String(Math.max(0, 1 - cursor.rippleProgress));
				} else cursorRipple.style.display = "none";
			} else cursorWrap.style.display = "none";
		}
	}
	postState(false);
}
function play(auto = false) {
	if (!bundle) return;
	if (!auto) hasInteracted = true;
	if (engine.elapsedMs >= bundle.duration_ms) pendingDeckSeek = true;
	engine.play(auto ? { auto: true } : void 0);
	prefetchAround(engine.elapsedMs);
	render();
	postState(true);
}
function pause() {
	if (engine.status !== "playing") return;
	engine.pause();
	render();
	postState(true);
}
function seek(ms) {
	if (!bundle) return;
	hasInteracted = true;
	pendingDeckSeek = true;
	activeMediaAction = "";
	engine.seek(ms);
	prefetchAround(engine.elapsedMs);
	render();
	postState(true);
}
function restart() {
	seek(0);
	play();
}
playBtn.addEventListener("click", () => engine.status === "playing" ? pause() : play());
restartBtn.addEventListener("click", restart);
prevChBtn.addEventListener("click", () => jumpChapter(-1));
nextChBtn.addEventListener("click", () => jumpChapter(1));
chapterPill.addEventListener("click", () => {
	setPanelOpen(true);
	companionUi?.setTab("chapters");
});
ccBtn.addEventListener("click", () => {
	captionsOn = !captionsOn;
	render();
});
trBtn.addEventListener("click", () => setPanelOpen(!panelOpen));
muteBtn.addEventListener("click", () => {
	engine.setMuted(!engine.muted);
	render();
	postState(true);
});
const applyPlayerShortcut = bindControls({
	showPanel: () => setPanelOpen(true),
	stage: stageEl,
	full: fsBtn,
	slides: fsStageBtn,
	toggle: () => playBtn.click(),
	skip: (delta) => seek(engine.elapsedMs + delta),
	chapter: jumpChapter,
	captions: () => ccBtn.click(),
	mute: () => muteBtn.click(),
	panel: () => trBtn.click(),
	search() {
		setPanelOpen(true);
		companionUi?.focusSearch();
	}
});
if (controlsHidden) {
	stageEl.tabIndex = 0;
	stageEl.setAttribute("role", "button");
	stageEl.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.code === "Space") {
			event.preventDefault();
			playBtn.click();
		}
	});
}
stageEl.addEventListener("click", () => playBtn.click());
const SHARE_TAB_LABELS = {
	all: "Transcript",
	chapters: "Chapters",
	code: "Code",
	links: "Links"
};
function refreshShareMenu() {
	if (!shareMenu || shareMenu.hidden || !bundle) return;
	const hasCaptions = Boolean(bundle.captions?.cues?.length);
	if (shareOptCaptionsRow) shareOptCaptionsRow.hidden = !hasCaptions;
	const tab = companionUi?.getTab?.() || initialTab;
	const tabName = SHARE_TAB_LABELS[tab] || "Transcript";
	if (shareTimeText) shareTimeText.textContent = `Start at ${formatTime(engine.elapsedMs)}`;
	if (shareCompanionText) shareCompanionText.textContent = panelOpen ? `Companion (Open · ${tabName})` : "Companion (Closed)";
	if (shareCaptionsText) shareCaptionsText.textContent = `Captions (${captionsOn ? "On" : "Off"})`;
	const activeCh = activeChapterAt(chapters, engine.elapsedMs);
	if (shareUrlInput) shareUrlInput.value = buildShareUrl(location.href, {
		elapsedMs: engine.elapsedMs,
		chapterId: activeCh?.id,
		chapterStartMs: activeCh?.start_ms,
		panelOpen,
		tab,
		captionsOn,
		hasCaptions
	}, {
		includeTime: Boolean(shareOptTime?.checked),
		includeCompanion: Boolean(shareOptCompanion?.checked),
		includeCaptions: Boolean(shareOptCaptions?.checked)
	});
}
viewer.onShare(() => {
	if (shareOptTime) shareOptTime.checked = Math.floor(engine.elapsedMs / 1e3) > 0;
	if (shareOptCompanion) shareOptCompanion.checked = true;
	refreshShareMenu();
});
for (const checkbox of [
	shareOptTime,
	shareOptCompanion,
	shareOptCaptions
]) checkbox?.addEventListener("change", refreshShareMenu);
shareUrlInput?.addEventListener("click", () => shareUrlInput.select());
let shareCopyTimer = 0;
shareCopyBtn?.addEventListener("click", async () => {
	refreshShareMenu();
	const text = shareUrlInput?.value || location.href;
	try {
		if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
		else {
			const ta = document.createElement("textarea");
			ta.value = text;
			ta.style.position = "fixed";
			ta.style.opacity = "0";
			document.body.append(ta);
			ta.select();
			document.execCommand("copy");
			ta.remove();
		}
		clearTimeout(shareCopyTimer);
		shareCopyBtn.textContent = "✓ Link copied";
		shareCopyTimer = setTimeout(() => {
			shareCopyBtn.textContent = "Copy link";
		}, 1500);
	} catch {}
});
window.addEventListener("message", (event) => {
	const data = event.data;
	if (!data || typeof data !== "object") return;
	if (event.source === deckFrame.contentWindow && event.origin !== new URL(rootBase).origin) return;
	if (data.type === "slidevideo-html-deck-key" && event.source === deckFrame.contentWindow) {
		applyPlayerShortcut(typeof data.key === "string" ? data.key : "", typeof data.code === "string" ? data.code : "");
		return;
	}
	if (data.type === "slidevideo-html-deck-step-applied" && event.source === deckFrame.contentWindow) {
		const appliedIdx = Number(data.index);
		const appliedClk = Number(data.click);
		if (Number.isFinite(appliedIdx) && Number.isFinite(appliedClk)) {
			appliedDeckStepKey = `${appliedIdx}:${appliedClk}`;
			if (bundle) {
				const st = deckStateAt(engine.elapsedMs);
				const desiredKey = `${st.index}:${st.click}`;
				if (appliedDeckStepKey === desiredKey) {
					initialDeckSynced = true;
					clearTimeout(initialDeckRevealTimer);
				} else {
					lastDeckStepKey = "";
					pendingDeckSeek = true;
				}
			}
		}
		invalidateRemoteDeckGeometry();
		if (bundle) {
			const sc = activeSceneAt(engine.elapsedMs);
			syncHtmlDeckMedia(Boolean(sc && sc.kind === "html-deck"), true);
			render();
		}
		return;
	}
	if (data.type === "slidevideo-html-deck-geometry" && event.source === deckFrame.contentWindow) {
		if (typeof data.generation === "number" && data.generation !== remoteDeckGeometryGeneration) return;
		const reqKey = typeof data.requestKey === "string" ? data.requestKey : "";
		if (reqKey) {
			pendingRemoteDeckGeometry.delete(reqKey);
			remoteDeckGeometryCache.set(reqKey, Array.isArray(data.geometry) ? data.geometry : []);
			if (bundle) render();
		}
		return;
	}
	if (data.type !== "webvideo-embed-command" || event.source !== window.parent) return;
	if (data.action === "play") play();
	else if (data.action === "pause") pause();
	else if (data.action === "restart") restart();
	else if (data.action === "seek") seek(data.ms);
	else if (data.action === "setRate" && viewer.setRate(data.rate)) {
		const sc = activeSceneAt(engine.elapsedMs);
		syncHtmlDeckMedia(Boolean(sc && sc.kind === "html-deck"), true);
		postState(true);
	} else if (data.action === "setMuted") {
		engine.setMuted(Boolean(data.muted));
		render();
		postState(true);
	}
});
function offerDirectPlayback() {
	const link = document.createElement("a");
	link.href = rootBase;
	link.rel = "noopener noreferrer";
	link.target = "_blank";
	link.textContent = "Open on " + externalHost;
	const command = document.createElement("input");
	command.readOnly = true;
	command.setAttribute("aria-label", "Local playback command");
	command.value = "npx @webvideo/play '" + bundleUrl.href.replaceAll("'", "%27") + "'";
	command.addEventListener("focus", () => command.select());
	const copy = document.createElement("button");
	copy.type = "button";
	copy.textContent = "Copy command";
	copy.onclick = async () => {
		try {
			await navigator.clipboard.writeText(command.value);
			copy.textContent = "Copied";
		} catch {
			command.select();
		}
	};
	banner.append(document.createElement("br"), link, " or run this command locally.", command, copy);
}
async function init() {
	let remoteFetchFailed = false;
	try {
		if (endpointError) throw new Error(endpointError);
		let res;
		try {
			res = await fetch(bundleUrl.toString());
		} catch {
			remoteFetchFailed = Boolean(externalHost);
			throw new Error(externalHost ? "Could not load the video. Check the URL and the host’s CORS settings." : `Failed to fetch ${bundleUrl}`);
		}
		if (!res.ok) throw new Error(`Failed to load webvideo.json (${res.status})`);
		bundle = await res.json();
		if (bundle?.version !== 1 || bundle.format !== "web" || !Array.isArray(bundle.scenes)) throw new Error("Expected a WebVideo v1 manifest");
		for (const sc of bundle?.scenes ?? []) if (sc.kind === "html-deck") assetUrl(sc.src);
		else if (sc.kind === "media") assetUrl(sc.src);
		else if (sc.kind === "diagram") assetUrl(sc.svg);
		else if (sc.kind === "webapp-keyframes") assetUrl(sc.manifest);
		for (const cue of bundle?.audio ?? []) assetUrl(cue.src);
		if (bundle.soundtrack) installSoundtrack(bundle.soundtrack);
		for (const ov of bundle?.overlays ?? []) assetUrl(ov.src);
		if (bundle?.branding?.logo) assetUrl(bundle.branding.logo);
		if (bundle?.fonts) assetUrl(bundle.fonts);
		if (bundle?.viewport?.width > 0 && bundle?.viewport?.height > 0) document.documentElement.style.setProperty("--sv-stage-ratio", `${bundle.viewport.width} / ${bundle.viewport.height}`);
		chapters = bundle.chapters?.length ? bundle.chapters : (bundle.scenes ?? []).map((s, idx) => ({
			id: s.id,
			index: idx + 1,
			title: s.title || (s.kind === "card" ? s.card?.title : s.id) || s.id,
			kind: s.kind === "webapp-keyframes" ? "flow" : s.kind === "slidev" ? "slide" : s.kind,
			start_ms: s.start_ms,
			end_ms: s.end_ms,
			transcript: [],
			links: [],
			snippets: []
		}));
		if (bundle.fonts) {
			const fontRes = await fetch(assetUrl(bundle.fonts));
			if (fontRes.ok) {
				const specs = await fontRes.json();
				const fontBase = new URL("./", assetUrl(bundle.fonts)).toString();
				for (const spec of specs) for (const file of spec.files) {
					const descriptors = {
						weight: "400 800",
						style: file.style || "normal"
					};
					if (file.unicodeRange) descriptors.unicodeRange = file.unicodeRange;
					const fontFileUrl = resolveScopedBundleUrl(file.file, fontBase);
					const face = new FontFace(spec.family, `url("${fontFileUrl.replace(/["\\]/g, "\\$&")}")`, descriptors);
					document.fonts.add(await face.load());
				}
			}
		}
		if (bundle.branding?.logo) {
			const logoImg = new Image();
			logoImg.src = assetUrl(bundle.branding.logo);
			viewer.logo(logoImg.src);
			await logoImg.decode().catch(() => {});
			if (logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) brandingLogo = logoImg;
		}
		for (const scene of bundle.scenes) if (scene.kind === "webapp-keyframes" && !flowManifests.has(scene.manifest)) {
			const mRes = await fetch(assetUrl(scene.manifest));
			if (!mRes.ok) throw new Error(`Failed to load flow manifest ${scene.manifest}`);
			const manifest = await mRes.json();
			for (const fr of manifest.frames ?? []) assetUrl(fr.src);
			flowManifests.set(scene.manifest, manifest);
		}
		const overlayPreloads = [];
		for (const overlay of bundle.overlays ?? []) {
			const img = document.createElement("img");
			img.alt = "";
			img.className = "sv-overlay-item";
			img.style.left = `${overlay.box.x * 100}%`;
			img.style.top = `${overlay.box.y * 100}%`;
			img.style.width = `${overlay.box.width * 100}%`;
			img.style.height = `${overlay.box.height * 100}%`;
			img.style.display = "none";
			overlaysLayer.appendChild(img);
			overlayNodes.set(overlay.id, img);
			overlayPreloads.push(new Promise((resolveImg, rejectImg) => {
				img.onload = () => {
					if (typeof img.decode === "function") img.decode().catch(() => {}).finally(resolveImg);
					else resolveImg();
				};
				img.onerror = () => rejectImg(/* @__PURE__ */ new Error(`Overlay image unavailable: ${overlay.src}`));
				img.src = assetUrl(overlay.src);
			}));
		}
		await Promise.all(overlayPreloads);
		const thumbnail = (chapter) => {
			const scene = activeSceneAt(chapter.start_ms);
			if (!scene) return;
			if (scene.kind === "html-deck") return {
				url: assetUrl(scene.src),
				...bundle.viewport,
				message: {
					type: "slidevideo-html-deck-step",
					...deckStateAt(chapter.start_ms),
					seek: true,
					playing: false
				}
			};
			if (scene.kind === "diagram") return assetUrl(scene.svg);
			if (scene.kind === "webapp-keyframes") {
				const manifest = flowManifests.get(scene.manifest);
				const frame = manifest && activeKeyframeAt(manifest, chapter.start_ms);
				if (frame) return assetUrl(frame.src);
			}
			if (scene.kind === "card") {
				const canvas = document.createElement("canvas");
				canvas.width = bundle.viewport.width;
				canvas.height = bundle.viewport.height;
				paintCard(canvas.getContext("2d"), bundle.viewport, scene.card, bundle.branding, brandingLogo);
				return canvas;
			}
		};
		scrubberUi = createSegmentedScrubber(timelineHost, {
			durationMs: Math.max(1, bundle.duration_ms),
			thumbnail,
			chapters,
			onSeek: seek
		});
		companionUi = createCompanionPanel(companionHost, {
			thumbnail,
			chapters,
			initialTab,
			onSeek: seek,
			onClose: () => trBtn.click(),
			onCopy: (detail) => postEvent("copy", detail),
			onLinkClick: (detail) => {
				if (engine.status === "playing") pause();
				postEvent("link", detail);
			},
			onTabChange: () => refreshShareMenu()
		});
		setPanelOpen(panelOpen);
		if (!bundle.captions?.cues?.length) ccBtn.style.display = "none";
		const initialMs = viewer.restore(rootBase, chapters, bundle.duration_ms);
		const initialScene = activeSceneAt(initialMs);
		const startupTasks = [];
		if (initialScene?.kind === "diagram") startupTasks.push(ensureDiagramSvg(assetUrl(initialScene.svg), initialScene.title));
		if (initialScene?.kind === "webapp-keyframes") {
			const manifest = flowManifests.get(initialScene.manifest);
			const firstFrame = manifest ? activeKeyframeAt(manifest, initialMs) : null;
			if (firstFrame) startupTasks.push(ensureFrameImage(firstFrame.src));
		}
		const firstAudio = (bundle.audio ?? []).find((cue) => cue.end_ms >= initialMs);
		if (firstAudio) startupTasks.push(ensureAudioCue(firstAudio.src).catch(() => {}));
		await Promise.all(startupTasks);
		const titles = presentationTitles(bundle);
		document.title = titles.page;
		if (heroTitleEl) heroTitleEl.textContent = titles.label;
		const features = [];
		if (chapters.length > 1) features.push(chapters.length + " chapters [ / ]");
		if (chapters.some((ch) => ch.transcript?.length)) features.push("Search transcript (/)");
		const resources = [];
		if (chapters.some((ch) => ch.snippets?.length)) resources.push("Copy code");
		if (chapters.some((ch) => ch.links?.length)) resources.push("Links");
		if (resources.length) trBtn.dataset.resources = resources.join(" · ");
		features.push(...resources);
		if (heroDurEl) heroDurEl.textContent = [formatTime(bundle.duration_ms), ...features].join(" · ");
		if (features.length) {
			trBtn.title = "Companion (T) · " + features.join(" · ");
			trBtn.setAttribute("aria-label", trBtn.title);
		}
		engine.report("ready", initialMs);
		stageEl.dataset.loading = "false";
		prefetchAround(engine.elapsedMs);
		render();
		postState(true);
		if (params.get("autoplay") === "1" || params.get("autoplay") === "true") play(true);
	} catch (error) {
		engine.report("error", engine.elapsedMs);
		stageEl.dataset.loading = "false";
		banner.textContent = error instanceof Error ? error.message : String(error);
		if (remoteFetchFailed) offerDirectPlayback();
		banner.style.display = "block";
		postState(true);
	}
}
init();
