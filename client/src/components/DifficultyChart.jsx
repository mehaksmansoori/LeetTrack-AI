import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = {
  Easy: "#4ade80",
  Medium: "#f59e0b",
  Hard: "#f87171"
};

const DifficultyChart = ({ data }) => (
  <div className="h-72 w-full">
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="solved" nameKey="difficulty" innerRadius={70} outerRadius={98} paddingAngle={3}>
          {data.map((entry) => (
            <Cell key={entry.difficulty} fill={COLORS[entry.difficulty] || "#60a5fa"} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: "var(--bg-tooltip)",
            border: "1px solid var(--border)",
            borderRadius: "16px",
            color: "var(--text-primary)"
          }}
        />
      </PieChart>
    </ResponsiveContainer>
  </div>
);

export default DifficultyChart;
