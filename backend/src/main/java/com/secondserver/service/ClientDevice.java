package com.secondserver.service;

/** A readable device and browser name from the browser's own description. */
public record ClientDevice(String device, String browser) {
    public static ClientDevice from(String userAgent) {
        String agent = userAgent == null ? "" : userAgent;
        String device = agent.contains("iPad") ? "iPad"
                : agent.contains("iPhone") ? "iPhone"
                : agent.contains("Android") ? (agent.contains("Mobile") ? "Android phone" : "Android tablet")
                : agent.contains("Windows") ? "Windows computer"
                : agent.contains("Macintosh") ? "Mac"
                : agent.contains("CrOS") ? "Chromebook"
                : agent.contains("Linux") ? "Linux computer"
                : "Unknown device";
        String browser = agent.contains("Edg") ? "Microsoft Edge"
                : agent.contains("OPR/") ? "Opera"
                : agent.contains("SamsungBrowser") ? "Samsung Internet"
                : agent.contains("Firefox/") || agent.contains("FxiOS") ? "Firefox"
                : agent.contains("Chrome/") || agent.contains("CriOS") ? "Chrome"
                : agent.contains("Safari/") ? "Safari"
                : "Unknown browser";
        return new ClientDevice(device, browser);
    }
}
