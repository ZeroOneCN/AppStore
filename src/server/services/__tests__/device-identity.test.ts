import { describe, expect, it } from "vitest";
import {
  maskDeviceMac,
  normalizeDeviceMac,
  normalizeDeviceModel,
  normalizeOsVersion,
  resolveDeviceKey,
} from "../device-identity";

describe("normalizeDeviceMac", () => {
  it("统一为小写冒号格式", () => {
    expect(normalizeDeviceMac("A4-BB-CC-DD-EE-01")).toBe("a4:bb:cc:dd:ee:01");
    expect(normalizeDeviceMac(" A4:2B:8C:4E:7A:1B ")).toBe("a4:2b:8c:4e:7a:1b");
  });

  it("过滤系统占位地址与非法格式", () => {
    expect(normalizeDeviceMac("02:00:00:00:00:00")).toBe("");
    expect(normalizeDeviceMac("00:00:00:00:00:00")).toBe("");
    expect(normalizeDeviceMac("ff:ff:ff:ff:ff:ff")).toBe("");
    // 本地管理位为 1：Android 10+ 按 SSID 轮换的随机 MAC，不能当唯一 ID
    expect(normalizeDeviceMac("06:11:22:33:44:55")).toBe("");
    expect(normalizeDeviceMac("not-a-mac")).toBe("");
    expect(normalizeDeviceMac(null)).toBe("");
  });
});

describe("resolveDeviceKey", () => {
  it("ANDROID_ID 派生键优先，MAC 仅作附加属性", () => {
    expect(resolveDeviceKey("aid:9774d56d682e549c", "A4:2B:8C:4E:7A:1B")).toBe("aid:9774d56d682e549c");
  });

  it("没有 ANDROID_ID 时使用可用 MAC 派生统一设备键", () => {
    expect(resolveDeviceKey("random-id-123", "A4:2B:8C:4E:7A:1B")).toBe("mac:a42b8c4e7a1b");
  });

  it("没有 MAC 时退回客户端 ID", () => {
    expect(resolveDeviceKey("aid:9774d56d682e549c", "")).toBe("aid:9774d56d682e549c");
    expect(resolveDeviceKey(" a42b8c4e7a1b5c60 ", "")).toBe("a42b8c4e7a1b5c60");
  });

  it("两者都缺失时返回空字符串", () => {
    expect(resolveDeviceKey("", "")).toBe("");
    expect(resolveDeviceKey(undefined, undefined)).toBe("");
  });
});

describe("maskDeviceMac", () => {
  it("只保留前两段与后两段", () => {
    expect(maskDeviceMac("a4:2b:8c:4e:7a:1b")).toBe("a4:2b:**:**:7a:1b");
    expect(maskDeviceMac("bad")).toBe("");
  });
});

describe("normalizeDeviceModel", () => {
  it("把内部型号翻译成厂商市场名", () => {
    expect(normalizeDeviceModel("  Xiaomi   M2012K11AC ")).toBe("Redmi K40");
    expect(normalizeDeviceModel("Xiaomi 23127PN0CC")).toBe("Xiaomi 14");
    expect(normalizeDeviceModel("23127PN0CC")).toBe("Xiaomi 14");
    expect(normalizeDeviceModel("vivo V2324A")).toBe("vivo X100 Pro");
    expect(normalizeDeviceModel("Samsung SM-G981B")).toBe("Samsung Galaxy S20 5G");
  });

  it("设备库未收录时保留厂商与型号", () => {
    expect(normalizeDeviceModel("vivo V2305A")).toBe("vivo V2305A");
    expect(normalizeDeviceModel("Pixel 8")).toBe("Google Pixel 8");
  });

  it("折叠空白并处理空值", () => {
    expect(normalizeDeviceModel("")).toBe("未知设备");
    expect(normalizeDeviceModel(undefined)).toBe("未知设备");
  });
});

describe("normalizeOsVersion", () => {
  it("去掉 API 等级后缀，使同一系统版本合并", () => {
    expect(normalizeOsVersion("Android 17 (API 37)")).toBe("Android 17");
    expect(normalizeOsVersion("Android 17（API 37）")).toBe("Android 17");
    expect(normalizeOsVersion("Android 17")).toBe("Android 17");
  });

  it("折叠空白并处理空值", () => {
    expect(normalizeOsVersion("  Android   16 ")).toBe("Android 16");
    expect(normalizeOsVersion("")).toBe("未知系统");
    expect(normalizeOsVersion(undefined)).toBe("未知系统");
  });
});
