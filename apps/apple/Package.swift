// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "UchivaCore",
    platforms: [.macOS(.v14), .iOS(.v18), .watchOS(.v11)],
    products: [.library(name: "UchivaCore", targets: ["UchivaCore"])],
    targets: [.target(name: "UchivaCore"), .testTarget(name: "UchivaCoreTests", dependencies: ["UchivaCore"])]
)
