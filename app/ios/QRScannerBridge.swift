// SPDX-License-Identifier: BUSL-1.1; Copyright (c) 2025 Social Connect Labs, Inc.; Licensed under BUSL-1.1 (see LICENSE); Apache-2.0 from 2029-06-11

//
//  QRScannerBridge.swift
//  Self
//
//  Created by Rémi Colin on 23/07/2024.
//

import Foundation
import SwiftQRScanner
import React
import UIKit
import CoreImage
import PDFKit

@objc(QRScannerBridge)
class QRScannerBridge: NSObject {
  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  func scanQRCode(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let rootViewController = UIApplication.shared.keyWindow?.rootViewController
      let qrScannerViewController = QRScannerViewController()
      qrScannerViewController.completionHandler = { result in
        resolve(result)
      }
      rootViewController?.present(qrScannerViewController, animated: true, completion: nil)
    }
  }

  @objc
  func scanQRCodeFromPhotoLibrary(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let rootViewController = UIApplication.shared.keyWindow?.rootViewController
      let photoLibraryQRScanner = PhotoLibraryQRScannerViewController()
      photoLibraryQRScanner.completionHandler = { result in
        resolve(result)
      }
      photoLibraryQRScanner.errorHandler = { error in
        reject("QR_SCAN_ERROR", error.localizedDescription, error)
      }
      rootViewController?.present(photoLibraryQRScanner, animated: true, completion: nil)
    }
  }

  @objc
  func scanQRCodeFromPDF(_ uri: String, password: String,
                         resolver resolve: @escaping RCTPromiseResolveBlock,
                         rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let url = PdfQRScanner.fileURL(from: uri) else {
        reject("PDF_OPEN_FAILED", "Invalid file URL", nil)
        return
      }
      guard let document = PDFDocument(url: url) else {
        reject("PDF_OPEN_FAILED", "Could not open PDF", nil)
        return
      }
      if document.isLocked {
        if !document.unlock(withPassword: password) {
          reject("INVALID_PASSWORD", "Incorrect password", nil)
          return
        }
      }
      if let qrCode = PdfQRScanner.findQR(in: document) {
        resolve(qrCode)
      } else {
        reject("QR_NOT_FOUND", "No QR code found in PDF", nil)
      }
    }
  }
}

/// Decrypts and rasterizes an e-Aadhaar PDF, then locates the Secure QR code.
///
/// The Secure QR's size and position vary across e-Aadhaar layouts; in the
/// current UIDAI layout it is drawn only ~91 pt wide (twice) on a single Letter
/// page, which is below CIDetector's decode threshold at low DPI (#2312). We
/// decode the whole page at a high DPI first, then re-render an overlapping tile
/// grid straight from the PDF at an even higher DPI. Rendering tiles from the
/// PDF (instead of upscaling the full-page raster) adds real detail from the
/// embedded QR image. This mirrors PdfQrHelper.kt on Android.
enum PdfQRScanner {
  // 220 DPI decodes 0 QRs on the current layout; 250+ decodes, 400+ decodes both copies.
  private static let fullPageDPI: CGFloat = 400
  // A 0.4-page Letter tile at 800 DPI is ~9.6 MP, leaving headroom for layouts
  // that draw the Secure QR smaller than the current ~91 pt.
  private static let tileDPI: CGFloat = 800
  // Per-render pixel budget (~64 MB at 4 bytes/pixel; Letter and A4 fit at
  // fullPageDPI). Anything larger renders at a proportionally lower DPI
  // instead of risking a memory kill.
  private static let maxPixels: CGFloat = 16_000_000

  // Overlapping 3x3 tile grid (same as PdfQrHelper.kt), normalized, top-left origin.
  private static let tileStarts: [CGFloat] = [0.0, 0.3, 0.6]
  private static let tileSize: CGFloat = 0.4

  // The Aadhaar Secure QR is a long numeric string; pages also carry
  // unrelated QRs (e.g. app-download links) that must not end the search.
  private static func isAadhaarSecureQr(_ value: String) -> Bool {
    value.count >= 100 && value.allSatisfy { $0.isASCII && $0.isNumber }
  }

  static func fileURL(from uri: String) -> URL? {
    if uri.hasPrefix("file://") {
      return URL(string: uri)
    }
    return URL(fileURLWithPath: uri)
  }

  static func findQR(in document: PDFDocument) -> String? {
    let pageCount = document.pageCount
    guard pageCount > 0 else { return nil }

    let pageIndices = pageCount == 1 ? [0] : [0, pageCount - 1]
    let pages = pageIndices.compactMap { document.page(at: $0) }
    let detector = QRImageDecoder.makeDetector()
    let fullPage = CGRect(x: 0, y: 0, width: 1, height: 1)

    func decode(_ page: PDFPage, region: CGRect, dpi: CGFloat) -> String? {
      // Release each multi-megapixel render before the next one; this runs on a
      // GCD queue whose autorelease pool only drains when the whole block ends.
      autoreleasepool { () -> String? in
        guard let image = renderPage(page, region: region, dpi: dpi) else { return nil }
        return QRImageDecoder.decodeAll(image, detector: detector).first(where: isAadhaarSecureQr)
      }
    }

    // 1) Full-page decode on each candidate page.
    for page in pages {
      if let qr = decode(page, region: fullPage, dpi: fullPageDPI) {
        return qr
      }
    }

    // 2) Overlapping tiles rendered at a higher DPI as a fallback.
    for page in pages {
      for y in tileStarts {
        for x in tileStarts {
          let tile = CGRect(x: x, y: y, width: tileSize, height: tileSize)
          if let qr = decode(page, region: tile, dpi: tileDPI) {
            return qr
          }
        }
      }
    }

    return nil
  }

  /// Renders `region` (normalized, top-left origin) of the page's media box at
  /// `dpi`, capped to `maxPixels`.
  private static func renderPage(_ page: PDFPage, region: CGRect, dpi: CGFloat) -> UIImage? {
    guard let pageRef = page.pageRef else { return nil }
    let bounds = page.bounds(for: .mediaBox)
    let regionWidth = bounds.width * region.width
    let regionHeight = bounds.height * region.height
    guard regionWidth > 0, regionHeight > 0 else { return nil }

    let scale = min(dpi / 72.0, (maxPixels / (regionWidth * regionHeight)).squareRoot())
    let size = CGSize(
      width: (regionWidth * scale).rounded(.down),
      height: (regionHeight * scale).rounded(.down)
    )
    guard size.width >= 1, size.height >= 1 else { return nil }

    // PDF user space has a bottom-left origin; the region's bottom-left corner
    // must land on the image's bottom-left corner after the flip below.
    let originX = bounds.minX + region.minX * bounds.width
    let originY = bounds.maxY - region.minY * bounds.height - regionHeight

    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    // Keep 8 bits per channel; the automatic range can pick a 16-bit wide-color
    // buffer on P3 devices, doubling memory for no decoding benefit.
    format.preferredRange = .standard
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      let cg = context.cgContext
      UIColor.white.setFill()
      cg.fill(CGRect(origin: .zero, size: size))
      cg.translateBy(x: 0, y: size.height)
      cg.scaleBy(x: scale, y: -scale)
      cg.translateBy(x: -originX, y: -originY)
      cg.drawPDFPage(pageRef)
    }
  }
}
