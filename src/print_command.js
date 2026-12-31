import iconv from 'iconv-lite'

export default class PrintCommand {

  // 配置 WIFI
  setWifi(inputSsid, inputPassword) {
    const ssid = iconv.encode(inputSsid, 'utf-8')
    const password = iconv.encode(inputPassword, 'utf-8')
    const size = ssid.length + password.length + 7

    // 计算校验位
    let xor = 0x1f ^ 0x77
    xor ^= ssid.length
    for (const byte of ssid) {
      xor ^= byte
    }
    xor ^= 0x03
    xor ^= 0x01
    xor ^= password.length
    for (const byte of password) {
      xor ^= byte
    }

    const data = []
    data.push(0x1f, 0x28, 0x0f)  // 设置 Wifi
    data.push(...this.#doubleDigit(size))  // 数据总长度
    data.push(0x1f, 0x77)
    data.push(ssid.length)  // SSID 长度
    data.push(...ssid)
    data.push(0x03, 0x01) // 固定 pm, km
    data.push(password.length)  // 密码长度
    data.push(...password)
    data.push(xor)

    return data
  }

  setDark(value) {
    const dark = parseInt(value)
    const config = []
    config.push(0x05)  // 波特率
    config.push(0x01) // 切刀开关，0 为可用
    config.push(0x00)  // 蜂鸣器开关
    config.push(0x00)  // 钱箱开关
    config.push(0x00)  // 打印宽度，0 为 576
    config.push(dark)  // 浓度选项
    config.push(0xff)  // codepage, 0xff 中文， 0xfd utf-8
    config.push(0x00)  // 7 无效
    config.push(0x00)  // 字体

    // 计算校验位
    let xor = 0x1f ^ 0x73
    for (const i of config) {
      xor ^= i
    }

    const data = []
    data.push(0x1f, 0x28, 0x0f)
    data.push(0x0c, 0x00) // 固定
    data.push(0x1f, 0x73) // 固定
    data.push(...config)
    data.push(xor)   // XOR 校验值

    return data
  }

  // 设置蓝牙名称
  setName(value) {
    const name = iconv.encode(value, 'utf-8')
    const length = name.length + 5 + 4

    // 计算校验位
    let xor = 0x1f ^ 0x42
    for (const byte of name) {
      xor ^= byte
    }

    const data = []
    data.push(0x1f, 0x28, 0x0f)
    data.push(...this.#doubleDigit(length))
    data.push(0x1f, 0x42)
    data.push(...name)
    data.push(0x00, 0x30, 0x30, 0x30, 0x30, 0x00) // 配对码 0000
    data.push(xor)

    return data
  }

  // 硬件设置
  setDevice(value = {}) {
    // 参数映射：[Mask 位, D 区下标, 字节数（大端）]
    const params = {
      bluetooth: [0x0001, 0, 1],        // 蓝牙开关 0-开启蓝牙 1-仅BLE 2-仅SPP 3-禁用蓝牙
      cutter: [0x0002, 1, 1],           // 切刀开关 0-开启切刀 1-禁用切刀 2-扣盖后自动切纸
      heatingDots: [0x0004, 2, 1],      // 加热点数 D2 = 点数 / 8
      heatOnTime: [0x0008, 3, 2],       // 加热 ON 时间
      heatOffTime: [0x0010, 5, 2],      // 加热 OFF 时间
      paperNearEnd: [0x0020, 7, 1],     // 纸将近开关 0-禁用 1-开启
      usbType: [0x0040, 8, 1],          // USB 设备类型 0-打印机类型 1-串口类型
      buzzer: [0x0080, 9, 4],           // 切刀后蜂鸣配置
      speed: [0x0100, 13, 1],           // 打印速度 0-6 对应速度表，超过 6 作为限速值
      cutterControl: [0x0400, 15, 1],   // 切刀硬件控制 f-仅全切 h-仅半切 r-半切全切对换
      drawerPulse: [0x0800, 16, 1],     // 脉冲功能 1-钱箱 0-电磁锁
      scale8x: [0x1000, 17, 1],         // 8 倍放大开关 1-使能 0-禁能
      invertPrint: [0x2000, 18, 1],     // 上下倒置打印 1-使能 0-禁能
      jamDetect: [0x4000, 19, 1],       // 防堵侦测开关 1-使能 0-禁能
      buttonDisable: [0x8000, 20, 1]    // 按键禁用开关 1-禁用 0-启用
    }

    const config = new Array(20).fill(0)
    let mask = 0

    for (const [key, val] of Object.entries(value)) {
      if (val === undefined || !params[key]) continue
      const [bit, index, size] = params[key]
      mask |= bit
      const num = key === 'cutterControl' && typeof val === 'string'
        ? val.charCodeAt(0)
        : parseInt(val)
      for (let i = 0; i < size; i++) {
        config[index + i] = (num >>> ((size - 1 - i) * 8)) & 0xff
      }
    }

    // 计算校验位（D0 ^ D1 ... ^ Dn）
    let xor = 0
    for (const byte of config) {
      xor ^= byte
    }

    const data = [0x1f, 0x53]
    data.push((mask >>> 24) & 0xff, (mask >>> 16) & 0xff, (mask >>> 8) & 0xff, mask & 0xff)  // m0...m3 开关 1 控制位（高字节在前）
    data.push(0x00, 0x00, 0x00, 0x00)  // m4...m7 预留固定为 0
    data.push(config.length)
    data.push(...config)
    data.push(xor)

    return data
  }

  // 设置加热时间（DP 私有协议）
  setTime(value) {
    const time = parseInt(value)
    const data = []
    data.push(0x1f, 0x2d, 0x31, 0x02)
    data.push(...this.#doubleDigit(time))

    return data
  }

  #doubleDigit(value) {
    return [value % 256, Math.floor(value / 256)]
  }

}
