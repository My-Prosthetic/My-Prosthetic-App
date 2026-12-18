import React from "react"
import Svg, { ClipPath, Defs, G, Path } from "react-native-svg"
import { useTheme } from "@/context/ThemeContext"
import type { AmputationLevel, LimbType } from "./AmputationLevelSelector"

export interface AmputationLevelPath {
	key: AmputationLevel
	svgPath: string
}

interface LimbDiagramProps {
	selectedLevel: AmputationLevel | null
	type: LimbType
}
const UPPER_PATHS: AmputationLevelPath[] = [
	{
		key: "forequarter",
		svgPath: "M131.258 -5.29224H-40.6035V35.286H131.258V-5.29224Z",
	},
	{
		key: "shoulder_disarticulation",
		svgPath: "M131.396 35.286H-40.6035V70.572H131.396V35.286Z",
	},
	{
		key: "short_upper_arm",
		svgPath: "M131.396 70.572H-40.6035V105.858H131.396V70.572Z",
	},
	{
		key: "medium_upper_arm",
		svgPath: "M131.396 105.858H-40.6035V141.144H131.396V105.858Z",
	},
	{
		key: "long_upper_arm",
		svgPath: "M131.396 141.144H-40.6035V176.43H131.396V141.144Z",
	},
	{
		key: "elbow_disarticulation",
		svgPath: "M131.396 176.43H-40.6035V211.715H131.396V176.43Z",
	},
	{
		key: "short_forearm",
		svgPath: "M131.396 211.715H-40.6035V247.001H131.396V211.715Z",
	},
	{
		key: "medium_forearm",
		svgPath: "M131.396 247.001H-40.6035V282.287H131.396V247.001Z",
	},
	{
		key: "long_forearm",
		svgPath: "M131.396 282.287H-40.6035V317.573H131.396V282.287Z",
	},
	{
		key: "wrist_disarticulation",
		svgPath: "M130.396 317.573H-44.6035V352.859H130.396V317.573Z",
	},
	{
		key: "partial_hand",
		svgPath: "M131.396 352.859H-40.6035V430H131.396V352.859Z",
	},
]

const LOWER_PATHS: AmputationLevelPath[] = [
	{
		key: "hemipelvectomy",
		svgPath: "M95.876 0.177633L-13.0293 1.00422L-12.7618 36.254L96.1435 35.4274L95.876 0.177633Z",
	},
	{
		key: "hip_disarticulation",
		svgPath: "M96.1435 35.4276L-12.7617 36.2542L-12.4793 73.4623L96.426 72.6357L96.1435 35.4276Z",
	},
	{
		key: "short_thigh",
		svgPath: "M96.4248 72.6359L-12.4805 73.4625L-12.1981 110.671L96.7072 109.844L96.4248 72.6359Z",
	},
	{
		key: "medium_thigh",
		svgPath: "M96.71 109.844L-12.1953 110.67L-11.9129 147.878L96.9924 147.052L96.71 109.844Z",
	},
	{
		key: "long_thigh",
		svgPath: "M96.9912 147.052L-11.9141 147.878L-11.6317 185.087L97.2736 184.26L96.9912 147.052Z",
	},
	{
		key: "knee_disarticulation",
		svgPath: "M97.5958 183.8L-11.4395 184.2L-11.1624 224.3L97.8728 223.5L97.5958 183.8Z",
	},
	{
		key: "short_lower_leg",
		svgPath: "M97.5557 221.468L-11.3496 222.295L-11.0672 259.503L97.8381 258.676L97.5557 221.468Z",
	},
	{
		key: "medium_lower_leg",
		svgPath: "M97.8389 258.676L-11.0664 259.503L-10.784 296.711L98.1213 295.884L97.8389 258.676Z",
	},
	{
		key: "long_lower_leg",
		svgPath: "M98.1201 295.884L-10.7852 296.711L-10.5027 333.919L98.4025 333.092L98.1201 295.884Z",
	},
	{
		key: "syme",
		svgPath: "M98.4033 333.092L-10.502 333.919L-10.2195 371.127L98.6857 370.3L98.4033 333.092Z",
	},
	{
		key: "partial_foot",
		svgPath: "M98.6845 370.3L-16.7715 371.177L-16.4445 414.26L99.0115 413.383L98.6845 370.3Z",
	},
]

const ARM_OUTLINE_PATH =
	"M1.27932 0.925707C18.3918 -1.21335 37.6434 -0.143824 50.4777 9.48195C60.1035 16.9687 64.3816 26.5944 65.4512 39.4288C67.5902 56.5413 64.3816 77.9319 59.034 98.253C59.034 124.991 56.8949 151.73 54.7559 173.12C54.7559 182.746 57.9644 191.302 57.9644 201.997C59.034 234.083 52.6168 272.586 47.2691 304.672C46.1996 315.368 47.2691 323.924 50.4777 332.48C57.9644 343.176 66.5207 356.01 70.7988 368.844C72.9379 375.261 71.8683 381.679 67.5902 383.818C63.3121 384.887 59.034 379.54 54.7559 372.053C51.5473 366.705 48.3387 363.497 46.1996 365.636C46.1996 381.679 45.1301 400.93 44.0606 413.765C43.5258 418.577 38.1781 418.577 37.1086 413.765C36.0391 400.93 35.5043 388.096 34.9695 379.54C34.4348 390.235 33.9 409.486 33.3652 423.39C32.8305 428.203 26.9481 428.203 26.4133 423.39C25.8785 409.486 25.3438 390.235 24.809 378.47C24.2742 389.165 23.7395 406.278 23.2047 418.043C22.6699 422.856 17.3223 422.856 16.7875 418.043C16.2528 406.278 15.718 392.374 15.1832 381.679C14.6485 391.304 14.1137 402 13.5789 408.417C13.0442 412.695 8.23127 412.695 7.69651 408.417C6.62698 394.513 5.55744 375.261 6.62698 356.01C7.69651 343.176 10.9051 333.55 13.0442 326.063C14.1137 317.507 14.1137 311.09 13.0442 304.672C10.9051 272.586 7.69651 236.222 8.76604 201.997C9.3008 191.302 10.9051 181.676 9.83557 169.912C7.69651 137.826 5.55744 103.601 5.55744 71.5147C4.48791 54.4022 1.27932 33.0116 0.209791 13.7601C-0.324974 6.27336 0.209791 1.99524 1.27932 0.925707Z"

const LEG_OUTLINE_PATH =
	"M36.4042 1.10919L88.7411 0.711959C93.6962 78.8992 89.7305 131.079 77.0421 183.325C79.3415 198.953 77.2796 214.613 72.9973 225.076C86.3586 261.479 73.5261 327.385 61.2622 345.092C57.2084 376.435 68.9933 400.945 66.9567 404.248C64.92 407.551 3.06138 404.733 3.06138 404.733C5.27912 374.269 44.5758 402.904 37.2793 347.02C29.9827 291.136 38.2644 246.2 42.4675 225.308C40.168 209.68 37.9082 199.267 42.1508 183.59C28.4729 105.469 23.7157 53.3554 36.4042 1.10919Z"

export const LimbDiagram = ({ selectedLevel, type }: LimbDiagramProps) => {
	const { colors } = useTheme()
	const isUpperLimb = type === "upper"
	const levels = isUpperLimb ? UPPER_PATHS : LOWER_PATHS
	const outlinePath = isUpperLimb ? ARM_OUTLINE_PATH : LEG_OUTLINE_PATH
	const clipPathId = isUpperLimb ? "armClip" : "legClip"

	return (
		<Svg
			width={isUpperLimb ? 74 : 94}
			height={isUpperLimb ? 430 : 408}
			viewBox={isUpperLimb ? "0 -2 72 430" : "0 0 94 407"}
		>
			<Defs>
				<ClipPath id={clipPathId}>
					<Path d={outlinePath} />
				</ClipPath>
			</Defs>
			<G clipPath={`url(#${clipPathId})`}>
				{levels.map((level, index) => {
					if (!level.svgPath) return null

					const isSelected = selectedLevel === level.key
					const fillColor = isSelected ? colors.blue1 : index % 2 === 0 ? colors.bg_1 : colors.blue0

					return <Path key={level.key} d={level.svgPath} fill={fillColor} />
				})}
			</G>
			<Path
				d={outlinePath}
				stroke={colors.blue2}
				strokeWidth={1.42}
				strokeLinejoin="round"
				fill="none"
			/>
		</Svg>
	)
}

export const LegDiagram = ({
	selectedLevel,
	variant,
}: {
	selectedLevel: AmputationLevel | null
	variant: LimbType
}) => <LimbDiagram selectedLevel={selectedLevel} type={variant} />
